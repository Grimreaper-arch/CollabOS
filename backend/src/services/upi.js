// Direct UPI payments without a payment gateway: the checkout shows a standard UPI QR code / app link
// ("upi://pay?…", the format every UPI app understands), the payer pays from their own UPI app, and
// then types the 12-digit UPI reference number (UTR) their app shows.
//
// UPI_ID set (e.g. yourname@okhdfcbank): payments really go to that UPI ID. There is no gateway to
// confirm them automatically, so the plan starts straight away and the reference is kept on the
// invoice for you to match against your bank statement.
// UPI_ID not set: demo mode. The QR points at a UPI ID with a bank handle that doesn't exist, so
// scanning it can't charge anyone, and "I've paid" completes the payment without a reference.

// "@collabos" is not a registered UPI handle (no bank uses it), so UPI apps refuse to pay this address.
const DEMO_UPI_ID = "billing@collabos";

export const upiConfigured = () => Boolean(process.env.UPI_ID?.trim());

export function upiDetails({ amount, reference, note }) {
    const demo = !upiConfigured();
    const vpa = demo ? DEMO_UPI_ID : process.env.UPI_ID.trim();
    const payee = process.env.UPI_PAYEE_NAME?.trim() || "CollabOS";
    const params = new URLSearchParams({
        pa: vpa,                              // payee address (UPI ID)
        pn: payee,                            // payee name shown in the app
        am: (amount / 100).toFixed(2),        // amount in rupees; paise are stored in the database
        cu: "INR",
        tn: note.slice(0, 50),                // note the payer sees
        tr: reference                         // our reference, so the payment can be matched later
    });
    // Spaces as %20 and the "@" in the UPI ID left as it is: some UPI apps don't decode "%40".
    const query = params.toString().replace(/\+/g, "%20").replace(/%40/g, "@");
    return { demo, vpa, payee, uri: `upi://pay?${query}` };
}

// A UPI transaction reference (UTR / RRN) is 12 digits.
export const isUtr = (value) => /^\d{12}$/.test(String(value || "").trim());
