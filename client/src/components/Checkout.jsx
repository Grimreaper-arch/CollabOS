// Paying for a plan: a summary with coupon, then Razorpay's checkout (or a demo payment screen when
// Razorpay keys aren't set up). Used on the Plan & billing page and right after creating an organization.
import { useEffect, useState } from "react";
import { api } from "../api/client";
import { useToast } from "../context/ToastContext";
import { ErrorText, Field, Icon, Input, Modal, Segmented } from "./ui";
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

// Pretend payment screen used when Razorpay keys aren't set up, so the whole flow can still be shown.
function DemoPayment({ amount, onPay, busy }) {
    const [method, setMethod] = useState("upi");
    return (
        <div className="space-y-4">
            <p className="flex items-start gap-2 rounded-lg border border-accent/30 bg-accent/10 p-3 text-[14px] text-accent">
                <Icon name="science" className="text-[17px]" />Demo mode: no money moves. Add Razorpay test keys to use the real Razorpay checkout.
            </p>
            <Segmented ariaLabel="Payment method" value={method} onChange={setMethod}
                options={[{ value: "upi", label: "UPI", icon: "qr_code_2" }, { value: "card", label: "Card", icon: "credit_card" }, { value: "netbanking", label: "Bank", icon: "account_balance" }]} />
            {method === "upi" && <Field label="UPI ID"><Input icon="alternate_email" defaultValue="success@demo" aria-label="UPI ID" /></Field>}
            {method === "card" && (
                <div className="grid grid-cols-2 gap-3">
                    <Field label="Card number" className="col-span-2"><Input icon="credit_card" defaultValue="4111 1111 1111 1111" aria-label="Card number" /></Field>
                    <Field label="Expiry"><Input defaultValue="12/30" aria-label="Expiry" /></Field>
                    <Field label="CVV"><Input defaultValue="123" aria-label="CVV" /></Field>
                </div>
            )}
            {method === "netbanking" && <Field label="Bank"><Input icon="account_balance" defaultValue="Demo Bank" aria-label="Bank" /></Field>}
            <button disabled={busy} onClick={() => onPay(method)} className="btn-primary h-11 w-full">
                {busy ? <><Icon name="progress_activity" className="animate-spin text-[20px]" />Processing…</> : <><Icon name="lock" className="text-[20px]" />Pay {rupees(amount)}</>}
            </button>
        </div>
    );
}

export default function CheckoutModal({ selection, onClose, onPaid }) {
    const toast = useToast();
    const [coupon, setCoupon] = useState("");
    const [price, setPrice] = useState(null);
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);
    const [demo, setDemo] = useState(null);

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
            const order = await api("/billing/checkout", { method: "POST", body: { ...selection, coupon: price?.coupon || "" } });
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

    const close = () => {
        if (demo && !busy) api(`/billing/payments/${demo.paymentId}/fail`, { method: "POST" }).catch(() => {});
        onClose();
    };

    const planName = selection.plan === "pro" ? "Pro" : "Scale";
    return (
        <Modal open onClose={close} title={`Upgrade to ${planName}`} description={selection.period === "yearly" ? "Billed yearly. Renew any time; nothing renews automatically." : "Billed monthly. Renew any time; nothing renews automatically."}>
            {demo ? <DemoPayment amount={demo.amount} onPay={payDemo} busy={busy} /> : (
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
                    <ErrorText>{error}</ErrorText>
                    <button disabled={busy || !price} onClick={pay} className="btn-primary h-11 w-full">
                        {busy ? <><Icon name="progress_activity" className="animate-spin text-[20px]" />Opening checkout…</> : <><Icon name="lock" className="text-[20px]" />Continue to payment</>}
                    </button>
                    <p className="flex items-center justify-center gap-1.5 text-center text-[13px] text-faint"><Icon name="lock" className="text-[14.5px]" />Payments are processed by Razorpay (test mode). UPI, cards and net banking supported.</p>
                </div>
            )}
            {demo && <div className="mt-3"><ErrorText>{error}</ErrorText></div>}
        </Modal>
    );
}

