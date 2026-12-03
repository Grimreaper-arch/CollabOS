import { useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import PricingTable from "../components/PricingTable";
import CheckoutModal from "../components/Checkout";
import { Icon } from "../components/ui";
import usePageTitle from "../utils/usePageTitle";

// The plan picked on the landing page ("Get Pro") is remembered until the organization exists.
export const PLAN_CHOICE_KEY = "collabos_plan_choice";
export const rememberPlan = (plan) => { try { if (plan) sessionStorage.setItem(PLAN_CHOICE_KEY, plan); } catch { /* storage unavailable */ } };
const takePlan = () => { try { const plan = sessionStorage.getItem(PLAN_CHOICE_KEY); sessionStorage.removeItem(PLAN_CHOICE_KEY); return plan; } catch { return null; } };

const STEPS = ["Account", "Organization", "Plan"];

// Onboarding step 3, right after someone creates an organization: pick Starter, Pro or Scale.
// Starter goes straight to the dashboard; a paid plan opens the payment screen first.
export default function ChoosePlan() {
    usePageTitle("Choose a plan");
    const { organization, refresh, can } = useAuth();
    const navigate = useNavigate();
    const [selection, setSelection] = useState(() => {
        const plan = takePlan();
        return plan === "pro" || plan === "scale" ? { plan, period: "yearly" } : null;
    });

    const finish = () => navigate("/dashboard", { replace: true });
    const paid = async () => {
        setSelection(null);
        await refresh().catch(() => {});
        finish();
    };

    // Only people who may manage billing choose the plan (the Owner who just created it always can).
    if (!can("billing.manage")) return <Navigate to="/dashboard" replace />;

    const action = (plan, period) => plan.id === "starter"
        ? <button onClick={finish} className="btn-secondary h-11 w-full text-[15px]">Start for free<Icon name="arrow_forward" className="text-[18px]" /></button>
        : <button onClick={() => setSelection({ plan: plan.id, period })} className={`${plan.id === "pro" ? "btn-primary" : "btn-secondary"} h-11 w-full text-[15px]`}><Icon name="lock" className="text-[17px]" />Choose {plan.name}</button>;

    return (
        <div className="min-h-screen px-5 py-8 sm:py-10">
            <div className="mx-auto max-w-6xl">
                <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                        <img src="/logo.svg" alt="" className="h-8 w-8" />
                        <span className="text-[17px] font-semibold text-ink">CollabOS</span>
                    </div>
                    <button onClick={finish} className="btn-ghost">Skip for now</button>
                </div>

                {/* Progress through sign-up */}
                <ol className="mx-auto mt-10 flex max-w-md items-center justify-between gap-2" aria-label="Sign-up progress">
                    {STEPS.map((step, i) => {
                        const done = i < 2;
                        return (
                            <li key={step} className="flex flex-1 items-center gap-2 last:flex-none">
                                <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[13px] font-semibold ${done ? "bg-success/15 text-success" : "bg-accent text-primary-ink"}`}>
                                    {done ? <Icon name="check" className="text-[17px]" /> : i + 1}
                                </span>
                                <span className={`text-[14px] ${done ? "text-muted" : "font-semibold text-ink"}`} aria-current={done ? undefined : "step"}>{step}</span>
                                {i < STEPS.length - 1 && <span className="mx-1 h-px flex-1 bg-line" />}
                            </li>
                        );
                    })}
                </ol>

                <div className="mt-10 text-center">
                    <h1 className="text-[32px] leading-tight font-semibold text-ink sm:text-[40px]">Choose a plan for {organization.name}</h1>
                    <p className="mx-auto mt-3 max-w-xl text-[16px] text-muted">
                        One plan covers everyone in the organization. Start free and upgrade later, or pick a paid plan now. You can change it any time from Plan & billing.
                    </p>
                </div>

                <div className="mt-10"><PricingTable renderAction={action} center /></div>

                <p className="mt-8 flex items-center justify-center gap-2 text-center text-[13.5px] text-faint">
                    <Icon name="lock" className="text-[16px]" />Secure payments by UPI, card or net banking · nothing renews automatically
                </p>
            </div>
            {selection && <CheckoutModal selection={selection} onClose={() => setSelection(null)} onPaid={paid} />}
        </div>
    );
}
