import { Link } from "react-router-dom";
import usePageTitle from "../utils/usePageTitle";

// The Privacy Policy and Terms of Service, public pages linked from sign-up, the landing page and
// Google's sign-in screen. Written to describe what CollabOS actually does with data.
const UPDATED = "3 December 2026";

const PRIVACY = [
    ["What we collect", [
        "Account details you enter: name, email address, password (stored only as a secure hash), and optional profile details such as institution, team, phone number, bio and profile photo.",
        "What you and your team create in CollabOS: organizations, roles, projects, tasks, comments, messages, files, code, meeting schedules and the questions you ask the assistant.",
        "Payment records for plan purchases: plan, amount, date and the payment reference. Card and bank details are entered on the payment provider's page and never reach CollabOS."
    ]],
    ["How we use it", [
        "To run the service: sign you in, show your work to the people you share it with, and send the emails you expect (verification and reset codes, invitations, reminders and receipts).",
        "The assistant sends your question and the relevant workspace data you can already see to an AI service (Microsoft Azure OpenAI) to write its answer. It acts only with your own permissions.",
        "We don't sell your data, use it for advertising, or share it with anyone except the services listed below that CollabOS needs to work."
    ]],
    ["Google accounts", [
        "If you sign in with Google, we receive your name, email address and profile picture.",
        "If you connect Google Calendar, CollabOS adds your task deadlines and meetings to your calendar and reads your events to show them in CollabOS. You can disconnect it at any time from the Calendar page.",
        "The service's own Gmail account is used only to send CollabOS emails. CollabOS never reads anyone's email.",
        "CollabOS's use of information received from Google APIs adheres to the Google API Services User Data Policy, including the Limited Use requirements."
    ]],
    ["Where it's stored", [
        "Data is stored in a MongoDB Atlas database. The website and server are hosted on cloud providers (such as Vercel and Render). Emails are sent through Gmail; payments are processed by Razorpay or your UPI app.",
        "Connections are encrypted (HTTPS), passwords are hashed, and access inside an organization is limited by roles and permissions."
    ]],
    ["Your choices", [
        "You can edit your profile, change your password, sign out everywhere, leave an organization, or (as an Owner) delete an organization and everything in it.",
        "To have your account deleted, contact the people who run your CollabOS workspace or open an issue on the project's GitHub page."
    ]],
    ["About this project", [
        "CollabOS is a student project built for a university course. This policy may change as the project changes; the date above shows the latest update."
    ]]
];

const TERMS = [
    ["Using CollabOS", [
        "You need an account to use CollabOS. Keep your password private and tell your organization's admins if you think someone else used your account.",
        "Use CollabOS lawfully. Don't upload anything you don't have the right to share, or anything harmful (malware, spam, abusive content), and don't try to access data you weren't given access to."
    ]],
    ["Your content", [
        "You keep ownership of what you create. You let CollabOS store it and show it to the people you share it with, only so the service can work.",
        "Organization Owners and admins control who can see and change their organization's work, and can remove content or members."
    ]],
    ["Plans and payments", [
        "Starter is free. Pro and Scale are prepaid for a month or a year and don't renew automatically. When a paid plan ends, your organization moves back to Starter's limits; nothing is deleted."
    ]],
    ["The service", [
        "CollabOS is a student project provided as it is, without guarantees of availability or fitness for a particular purpose. Features may change, and the service may be paused or ended.",
        "We may suspend accounts that break these terms."
    ]]
];

function LegalPage({ title, sections }) {
    usePageTitle(title);
    return (
        <div className="min-h-screen bg-page">
            <header className="border-b border-line-soft">
                <div className="mx-auto flex h-16 max-w-[760px] items-center justify-between px-5">
                    <Link to="/" className="flex items-center gap-2.5 text-[17px] font-semibold text-white"><img className="h-7 w-7" src="/logo.svg" alt="" />CollabOS</Link>
                    <nav className="flex gap-4 text-[14px] text-muted">
                        <Link to="/privacy" className="hover:text-white">Privacy</Link>
                        <Link to="/terms" className="hover:text-white">Terms</Link>
                    </nav>
                </div>
            </header>
            <main className="mx-auto max-w-[760px] px-5 py-12">
                <h1 className="text-[34px] leading-tight font-semibold text-ink">{title}</h1>
                <p className="mt-2 text-[14.5px] text-faint">Last updated {UPDATED}</p>
                {sections.map(([heading, paragraphs]) => (
                    <section key={heading} className="mt-9">
                        <h2 className="text-[19px] font-semibold text-ink">{heading}</h2>
                        <ul className="mt-3 list-disc space-y-2.5 pl-5 text-[15.5px] leading-relaxed text-zinc-300 marker:text-accent">
                            {paragraphs.map((p) => <li key={p}>{p}</li>)}
                        </ul>
                    </section>
                ))}
            </main>
        </div>
    );
}

export const Privacy = () => <LegalPage title="Privacy Policy" sections={PRIVACY} />;
export const Terms = () => <LegalPage title="Terms of Service" sections={TERMS} />;
