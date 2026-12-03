// Paying for a plan: a summary with coupon, then either UPI (QR code, services/upi.js on the server)
// or cards / net banking through Razorpay's checkout (a demo screen when Razorpay keys aren't set up).
// Used on the Plan & billing page and right after creating an organization.
import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { api } from "../api/client";
import { useToast } from "../context/ToastContext";
import { ErrorText, Field, Icon, Input, Modal, Segmented, Select } from "./ui";
import { rupees } from "../utils/plans";

export const longDate = (value) => new Date(value).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" });

// Razorpay's checkout script, loaded only when someone pays.
function loadRazorpay() {
    if (window.Razorpay) return Promise.resolve();
    return new Promise((resolve, reject) => {
        const script = Object.assign(document.createElement("script"), { src: "https://checkout.razorpay.com/v1/checkout.js", onload: resolve });
        script.onerror = () => reject(new Error("Couldn't load Razorpay. Check your internet connection."));
        document.body.appendChild(script);
    });
}

// ---------- Checkout ----------

// Card / net banking screen used when Razorpay keys aren't set up (no money moves on this screen).
const CARD_RULES = {
    number: [(v) => /^\d{12,19}$/.test(v.replace(/\s/g, "")), "Enter the 12 to 19 digit card number."],
    expiry: [(v) => /^(0[1-9]|1[0-2])\/\d{2}$/.test(v.trim()), "Use MM/YY, e.g. 08/29."],
    cvv: [(v) => /^\d{3,4}$/.test(v.trim()), "3 or 4 digits."],
    name: [(v) => v.trim().length > 1, "Enter the name on the card."]
};

function DemoPayment({ amount, onPay, busy }) {
    const [method, setMethod] = useState("card");
    const [card, setCard] = useState({ number: "", expiry: "", cvv: "", name: "" });
    const [bank, setBank] = useState("");
    const [touched, setTouched] = useState(false);
    const problem = (key) => (touched && !CARD_RULES[key][0](card[key]) ? CARD_RULES[key][1] : undefined);
    const valid = method === "card" ? Object.keys(CARD_RULES).every((k) => CARD_RULES[k][0](card[k])) : Boolean(bank);
    const set = (key, value) => setCard((c) => ({ ...c, [key]: value }));
    // 4111111111111111 -> "4111 1111 1111 1111"; 0829 -> "08/29"
    const spaced = (v) => v.replace(/\D/g, "").slice(0, 19).replace(/(\d{4})(?=\d)/g, "$1 ");
    const expiry = (v) => { const d = v.replace(/\D/g, "").slice(0, 4); return d.length > 2 ? `${d.slice(0, 2)}/${d.slice(2)}` : d; };

    const submit = (event) => {
        event.preventDefault();
        setTouched(true);
        if (valid) onPay(method);
    };

    return (
        <form onSubmit={submit} className="space-y-4" noValidate>
            <Segmented ariaLabel="Payment method" value={method} onChange={setMethod}
                options={[{ value: "card", label: "Card", icon: "credit_card" }, { value: "netbanking", label: "Net banking", icon: "account_balance" }]} />
            {method === "card" ? (
                <div className="grid grid-cols-2 gap-3">
                    <Field label="Card number" className="col-span-2" error={problem("number")}><Input icon="credit_card" value={card.number} onChange={(e) => set("number", spaced(e.target.value))} inputMode="numeric" autoComplete="cc-number" placeholder="1234 5678 9012 3456" aria-label="Card number" /></Field>
                    <Field label="Expiry" error={problem("expiry")}><Input value={card.expiry} onChange={(e) => set("expiry", expiry(e.target.value))} inputMode="numeric" autoComplete="cc-exp" placeholder="MM/YY" aria-label="Expiry" /></Field>
                    <Field label="CVV" error={problem("cvv")}><Input type="password" value={card.cvv} onChange={(e) => set("cvv", e.target.value.replace(/\D/g, "").slice(0, 4))} inputMode="numeric" autoComplete="cc-csc" placeholder="123" aria-label="CVV" /></Field>
                    <Field label="Name on card" className="col-span-2" error={problem("name")}><Input icon="person" value={card.name} onChange={(e) => set("name", e.target.value)} autoComplete="cc-name" placeholder="As printed on the card" aria-label="Name on card" /></Field>
                </div>
            ) : (
                <Field label="Bank" error={touched && !bank ? "Choose your bank." : undefined}>
                    <Select value={bank} onChange={setBank} ariaLabel="Bank" placeholder="Choose your bank"
                        options={["State Bank of India", "HDFC Bank", "ICICI Bank", "Axis Bank", "Kotak Mahindra Bank", "Punjab National Bank", "Bank of Baroda", "Yes Bank"].map((b) => ({ value: b, label: b, icon: "account_balance" }))} />
                </Field>
            )}
            <button disabled={busy} className="btn-primary h-11 w-full">
                {busy ? <><Icon name="progress_activity" className="animate-spin text-[20px]" />Processing…</> : <><Icon name="lock" className="text-[20px]" />Pay {rupees(amount)}</>}
            </button>
        </form>
    );
}

// Pay by UPI: scan the QR with any UPI app (or tap "Open UPI app" on a phone), then confirm with the
// 12-digit reference the app shows. In demo mode the QR can't be paid and the reference is optional.
function UpiPayment({ upi, busy, onConfirm, onBack }) {
    const [qr, setQr] = useState("");
    const [utr, setUtr] = useState("");
    const [copied, setCopied] = useState(false);

    useEffect(() => {
        QRCode.toDataURL(upi.uri, { width: 232, margin: 1, color: { dark: "#0a0f11", light: "#ffffff" } }).then(setQr).catch(() => setQr(""));
    }, [upi.uri]);

    const copy = () => navigator.clipboard?.writeText(upi.vpa).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }).catch(() => {});
    const valid = /^\d{12}$/.test(utr);

    return (
        <div className="space-y-4">
            <div className="flex flex-col items-center gap-4 rounded-xl border border-line bg-inset p-4 sm:flex-row sm:items-start">
                <div className="flex h-[176px] w-[176px] shrink-0 items-center justify-center rounded-lg bg-white p-2">
                    {qr ? <img src={qr} alt={`UPI QR code to pay ${rupees(upi.amount)} to ${upi.vpa}`} className="h-full w-full" /> : <Icon name="qr_code_2" className="text-[48px] text-zinc-400" />}
                </div>
                <div className="min-w-0 flex-1 text-center sm:text-left">
                    <p className="text-[13px] text-faint">Amount</p>
                    <p className="text-[26px] leading-tight font-semibold text-ink tabular-nums">{rupees(upi.amount)}</p>
                    <p className="mt-3 text-[13px] text-faint">Pay to</p>
                    <p className="flex items-center justify-center gap-1.5 sm:justify-start">
                        <span className="truncate font-mono text-[14px] text-zinc-100">{upi.vpa}</span>
                        <button type="button" onClick={copy} className="btn-icon h-7 w-7" aria-label="Copy UPI ID"><Icon name={copied ? "check" : "content_copy"} className="text-[15px]" /></button>
                    </p>
                    <p className="text-[13px] text-muted">{upi.payee} · ref {upi.reference}</p>
                    <a href={upi.uri} className="btn-secondary btn-sm mt-3 sm:hidden"><Icon name="open_in_new" className="text-[16px]" />Open UPI app</a>
                </div>
            </div>
            <ol className="space-y-1.5 text-[14px] text-muted">
                <li className="flex gap-2"><span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white/[0.07] text-[12px] font-semibold text-zinc-200">1</span>Scan with Google Pay, PhonePe, Paytm, BHIM or your bank's UPI app.</li>
                <li className="flex gap-2"><span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white/[0.07] text-[12px] font-semibold text-zinc-200">2</span>Check the amount and pay.</li>
                <li className="flex gap-2"><span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white/[0.07] text-[12px] font-semibold text-zinc-200">3</span>Enter the 12-digit UPI reference (UTR) the app shows.</li>
            </ol>
            <Field label="UPI reference number (UTR)" error={utr && !valid ? "It's 12 digits, e.g. 512345678901." : undefined}>
                <Input icon="tag" value={utr} onChange={(e) => setUtr(e.target.value.replace(/\D/g, "").slice(0, 12))} inputMode="numeric" placeholder="12-digit number from your UPI app" aria-label="UPI reference number" className="tabular-nums" />
            </Field>
            <div className="flex gap-2">
                <button type="button" onClick={onBack} disabled={busy} className="btn-ghost">Back</button>
                <button type="button" disabled={busy || (!upi.demo && !valid) || (utr && !valid)} onClick={() => onConfirm(utr)} className="btn-primary h-11 flex-1">
                    {busy ? <><Icon name="progress_activity" className="animate-spin text-[20px]" />Confirming…</> : <><Icon name="check_circle" className="text-[20px]" />I've paid {rupees(upi.amount)}</>}
                </button>
            </div>
        </div>
    );
}

const METHODS = [
    { id: "upi", icon: "qr_code_2", title: "UPI", text: "Scan a QR code with any UPI app" },
    { id: "card", icon: "credit_card", title: "Card or net banking", text: "Debit/credit card, net banking, wallets" }
];

export default function CheckoutModal({ selection, onClose, onPaid }) {
    const toast = useToast();
    const [coupon, setCoupon] = useState("");
    const [price, setPrice] = useState(null);
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);
    const [demo, setDemo] = useState(null);
    const [upi, setUpi] = useState(null);
    const [method, setMethod] = useState("upi");

    const loadQuote = (code = "") => api("/billing/quote", { method: "POST", body: { ...selection, coupon: code } })
        .then((q) => { setPrice(q); setError(""); })
        .catch((e) => setError(e.message));

    useEffect(() => { loadQuote(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

    const verify = async (body) => {
        const result = await api("/billing/verify", { method: "POST", body });
        toast.success(`You're on ${result.plan.name}!`, `Active until ${longDate(result.plan.expiresAt)}. A receipt is on its way to your email.`);
        onPaid();
    };

    const pay = async () => {
        setBusy(true);
        setError("");
        try {
            const order = await api("/billing/checkout", { method: "POST", body: { ...selection, coupon: price?.coupon || "", method } });
            if (order.provider === "upi") {
                setUpi(order);
                setBusy(false);
                return;
            }
            if (order.provider === "demo") {
                setDemo(order);
                setBusy(false);
                return;
            }
            await loadRazorpay();
            const checkout = new window.Razorpay({
                key: order.keyId,
                order_id: order.orderId,
                amount: order.amount,
                currency: order.currency,
                name: "CollabOS",
                description: `${order.description} · ${order.organization}`,
                prefill: order.prefill,
                theme: { color: "#1fa596" },
                handler: (response) => verify({ paymentId: order.paymentId, ...response }).catch((e) => setError(e.message)).finally(() => setBusy(false)),
                modal: {
                    ondismiss: () => {
                        api(`/billing/payments/${order.paymentId}/fail`, { method: "POST" }).catch(() => {});
                        setBusy(false);
                    }
                }
            });
            checkout.on("payment.failed", (response) => setError(response.error?.description || "The payment failed."));
            checkout.open();
        } catch (e) {
            setError(e.message);
            setBusy(false);
        }
    };

    const payDemo = async (method) => {
        setBusy(true);
        await new Promise((r) => setTimeout(r, 1200));
        try {
            await verify({ paymentId: demo.paymentId, method });
        } catch (e) {
            setError(e.message);
            setBusy(false);
        }
    };

    const confirmUpi = async (utr) => {
        setBusy(true);
        setError("");
        try {
            const result = await api("/billing/upi/confirm", { method: "POST", body: { paymentId: upi.paymentId, utr } });
            toast.success(`You're on ${result.plan.name}!`, `Active until ${longDate(result.plan.expiresAt)}. A receipt is on its way to your email.`);
            onPaid();
        } catch (e) {
            setError(e.message);
            setBusy(false);
        }
    };

    // Leaving a started payment marks it cancelled, so it doesn't sit in the history as pending.
    const cancelStarted = () => {
        const started = demo || upi;
        if (started && !busy) api(`/billing/payments/${started.paymentId}/fail`, { method: "POST" }).catch(() => {});
    };
    const close = () => { cancelStarted(); onClose(); };
    const back = () => { cancelStarted(); setUpi(null); setError(""); };

    const planName = selection.plan === "pro" ? "Pro" : "Scale";
    return (
        <Modal open onClose={close} title={`Upgrade to ${planName}`} description={selection.period === "yearly" ? "Billed yearly. Renew any time; nothing renews automatically." : "Billed monthly. Renew any time; nothing renews automatically."}>
            {upi ? <UpiPayment upi={upi} busy={busy} onConfirm={confirmUpi} onBack={back} /> : demo ? <DemoPayment amount={demo.amount} onPay={payDemo} busy={busy} /> : (
                <div className="space-y-5">
                    <div className="rounded-lg border border-line bg-inset p-4 text-[15px]">
                        <div className="flex justify-between text-muted"><span>{planName} · {selection.period === "yearly" ? "1 year" : "1 month"}</span><span className="tabular-nums text-zinc-200">{price ? rupees(price.listPrice) : "…"}</span></div>
                        {price?.discount > 0 && <div className="mt-2 flex justify-between text-success"><span>{price.coupon} · {price.couponDescription}</span><span className="tabular-nums">−{rupees(price.discount)}</span></div>}
                        <div className="mt-3 flex justify-between border-t border-line-soft pt-3 font-semibold text-white"><span>Total</span><span className="tabular-nums">{price ? rupees(price.amount) : "…"}</span></div>
                    </div>
                    <form onSubmit={(e) => { e.preventDefault(); loadQuote(coupon); }} className="flex gap-2">
                        <div className="flex-1"><Input icon="sell" value={coupon} onChange={(e) => setCoupon(e.target.value.toUpperCase())} placeholder="Coupon code (try STUDENT50)" aria-label="Coupon code" className="tabular-nums" /></div>
                        <button disabled={!coupon} className="btn-secondary shrink-0">Apply</button>
                    </form>
                    <fieldset>
                        <legend className="label">Pay with</legend>
                        <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Payment method">
                            {METHODS.map((m) => {
                                const on = method === m.id;
                                return (
                                    <button key={m.id} type="button" role="radio" aria-checked={on} onClick={() => setMethod(m.id)}
                                        className={`flex items-start gap-3 rounded-lg border p-3 text-left transition-colors ${on ? "border-accent/60 bg-accent/[0.08]" : "border-line bg-white/[0.02] hover:border-line-strong"}`}>
                                        <span className={`tile h-9 w-9 ${on ? "tile-teal" : ""}`}><Icon name={m.icon} className="text-[19px]" /></span>
                                        <span className="min-w-0 flex-1">
                                            <span className="block text-[14.5px] font-semibold text-zinc-100">{m.title}</span>
                                            <span className="block text-[13px] leading-snug text-muted">{m.text}</span>
                                        </span>
                                        <span className={`mt-1 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${on ? "border-accent bg-accent" : "border-zinc-600"}`}>{on && <span className="h-1.5 w-1.5 rounded-full bg-primary-ink" />}</span>
                                    </button>
                                );
                            })}
                        </div>
                    </fieldset>
                    <ErrorText>{error}</ErrorText>
                    <button disabled={busy || !price} onClick={pay} className="btn-primary h-11 w-full">
                        {busy ? <><Icon name="progress_activity" className="animate-spin text-[20px]" />Opening checkout…</> : <><Icon name="lock" className="text-[20px]" />{method === "upi" ? `Pay ${price ? rupees(price.amount) : ""} with UPI` : "Continue to payment"}</>}
                    </button>
                    <p className="flex items-center justify-center gap-1.5 text-center text-[13px] text-faint"><Icon name="lock" className="text-[14.5px]" />{method === "upi" ? "Paid directly from your UPI app. Nothing renews automatically." : "Cards and net banking are processed securely by Razorpay."}</p>
                </div>
            )}
            {(demo || upi) && <div className="mt-3"><ErrorText>{error}</ErrorText></div>}
        </Modal>
    );
}

