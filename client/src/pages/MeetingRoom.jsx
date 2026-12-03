import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useMeeting } from "../context/MeetingContext";
import { Avatar, Badge, Empty, Icon, PageSkeleton, Tooltip } from "../components/ui";

// The meeting page: a preview ("lobby") before joining, then the full call. The call itself runs in
// context/MeetingContext.jsx, so leaving this page doesn't end it; a small call window follows you.

// A video tile. Video only: everyone's sound plays from MeetingContext, so it continues on other pages.
export function Tile({ name, user, stream, audio, video, screen, self, compact = false }) {
    const ref = useRef(null);
    useEffect(() => {
        if (ref.current && ref.current.srcObject !== stream) ref.current.srcObject = stream || null;
    }, [stream]);
    const showVideo = Boolean(stream) && (video || screen);
    return (
        <div className={`relative flex min-h-0 items-center justify-center overflow-hidden rounded-xl border border-white/[0.06] bg-[#0b1214] ${compact ? "h-full w-full" : "aspect-video"}`}>
            <video ref={ref} autoPlay playsInline muted
                className={`h-full w-full ${screen ? "object-contain" : "object-cover"} ${self && !screen ? "-scale-x-100" : ""} ${showVideo ? "" : "invisible absolute"}`} />
            {!showVideo && <Avatar user={user || { fullName: name }} size={compact ? "h-10 w-10 text-sm" : "h-20 w-20 text-2xl"} />}
            {!compact && (
                <div className="absolute bottom-2.5 left-2.5 flex items-center gap-1.5 rounded-lg bg-black/55 px-2 py-1 text-[13px] text-white backdrop-blur">
                    {!audio && <Icon name="mic_off" className="text-[15px] text-danger" />}
                    {screen && <Icon name="present_to_all" className="text-[15px] text-accent" />}
                    {name}{self ? " (you)" : ""}
                </div>
            )}
        </div>
    );
}

export function ControlButton({ on, onClick, icon, offIcon, label, danger, badge, small = false }) {
    return (
        <Tooltip label={label}>
            <button onClick={onClick} aria-label={label} aria-pressed={on}
                className={`relative flex items-center justify-center rounded-full transition-colors ${small ? "h-9 w-9" : "h-12 w-12"} ${danger ? "bg-danger text-white hover:bg-danger/85" : on ? "bg-white/[0.08] text-white hover:bg-white/[0.14]" : "bg-danger/90 text-white hover:bg-danger"}`}>
                <Icon name={on || danger ? icon : offIcon || icon} className={small ? "text-[19px]" : ""} />
                {badge > 0 && <span className="absolute -top-1 -right-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-accent px-1 text-[11px] font-bold text-primary-ink">{badge > 9 ? "9+" : badge}</span>}
            </button>
        </Tooltip>
    );
}

export const formatClock = (ms) => {
    const s = Math.max(0, Math.floor(ms / 1000));
    const h = Math.floor(s / 3600);
    const mm = String(Math.floor((s % 3600) / 60)).padStart(h ? 2 : 1, "0");
    return `${h ? `${h}:` : ""}${mm}:${String(s % 60).padStart(2, "0")}`;
};

// Ticks once a second (for the call clock).
export function useNow(active) {
    const [now, setNow] = useState(Date.now());
    useEffect(() => {
        if (!active) return;
        const timer = setInterval(() => setNow(Date.now()), 1000);
        return () => clearInterval(timer);
    }, [active]);
    return now;
}

function Chat({ call }) {
    const [text, setText] = useState("");
    const feed = useRef(null);
    useEffect(() => { feed.current?.scrollTo({ top: feed.current.scrollHeight, behavior: "smooth" }); }, [call.chat]);
    const send = (event) => {
        event.preventDefault();
        call.sendChat(text);
        setText("");
    };
    return (
        <aside className="card flex w-full shrink-0 flex-col overflow-hidden lg:w-80" aria-label="Call chat">
            <div className="flex items-center justify-between border-b border-line-soft px-4 py-3">
                <p className="text-[15px] font-semibold text-ink">Call chat</p>
                <button onClick={() => call.setChatOpen(false)} className="btn-icon" aria-label="Close chat"><Icon name="close" /></button>
            </div>
            <div ref={feed} className="min-h-40 flex-1 space-y-3 overflow-y-auto p-4">
                {call.chat.length ? call.chat.map((m, i) => {
                    const mine = m.userId === call.user._id;
                    return (
                        <div key={i} className={`flex flex-col ${mine ? "items-end" : "items-start"}`}>
                            <p className="mb-0.5 text-[12px] text-faint">{mine ? "You" : m.from} · {new Date(m.at).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}</p>
                            <p className={`max-w-[90%] rounded-2xl px-3 py-1.5 text-[14.5px] break-words whitespace-pre-wrap ${mine ? "rounded-tr-md bg-accent/[0.14] text-zinc-50" : "rounded-tl-md bg-white/[0.05] text-zinc-100"}`}>{m.text}</p>
                        </div>
                    );
                }) : <p className="pt-6 text-center text-[13.5px] text-faint">Messages are visible to everyone in the call and disappear when it ends.</p>}
            </div>
            <form onSubmit={send} className="flex gap-2 border-t border-line-soft p-3">
                <input value={text} onChange={(e) => setText(e.target.value)} maxLength={500} className="field" placeholder="Message everyone" aria-label="Chat message" autoFocus />
                <button disabled={!text.trim()} className="btn-primary w-10 shrink-0 px-0" aria-label="Send"><Icon name="send" fill className="text-[17px]" /></button>
            </form>
        </aside>
    );
}

export default function MeetingRoom() {
    const { roomId } = useParams();
    const navigate = useNavigate();
    const call = useMeeting();
    const here = call.roomId === roomId;
    const inOtherCall = call.phase === "in" && !here;
    const now = useNow(call.phase === "in" && here);

    // Open this meeting's preview, unless we're already in it (or in another call).
    useEffect(() => {
        if (!inOtherCall) call.prepare(roomId);
    }, [roomId, inOtherCall]); // eslint-disable-line react-hooks/exhaustive-deps

    // Leaving the page from the preview turns the camera off again; leaving during a call doesn't end it.
    useEffect(() => () => call.cancelLobby(), []); // eslint-disable-line react-hooks/exhaustive-deps

    if (inOtherCall) {
        return (
            <div className="card mx-auto mt-10 max-w-md">
                <Empty icon="call" title="You're already in a call" action={(
                    <div className="flex justify-center gap-2">
                        <Link to={`/meet/${call.roomId}`} className="btn-primary">Return to {call.details?.meeting.title || "call"}</Link>
                        <button onClick={() => { call.leave(); call.reset(); }} className="btn-secondary">Leave it and open this one</button>
                    </div>
                )}>Leave your current call before joining another one.</Empty>
            </div>
        );
    }
    if (call.detailsError) return <div className="card"><Empty icon="videocam_off" title={call.detailsError} action={<Link to="/meetings" className="btn-secondary btn-sm">Back to meetings</Link>} /></div>;
    if (!here || !call.details) return <PageSkeleton />;

    const meeting = call.details.meeting;
    const limits = call.details.limits;

    if (call.phase === "ended") {
        return (
            <div className="card mx-auto mt-10 max-w-md p-8 text-center">
                <span className="tile mx-auto h-14 w-14 rounded-2xl"><Icon name="call_end" className="text-[26px]" /></span>
                <h1 className="mt-5 text-[24px] font-semibold text-ink">You left the call</h1>
                <p className="mt-2 text-muted">{call.endReason || meeting.title}</p>
                {call.endReason.includes("limit") && <p className="mt-3 text-[14.5px] text-faint">Pro and Scale have no time limit. <Link to="/billing" className="text-accent hover:underline">See plans</Link></p>}
                <div className="mt-6 flex justify-center gap-2">
                    <button onClick={() => { call.reset(); call.prepare(roomId); }} className="btn-secondary">Rejoin</button>
                    <button onClick={() => { call.reset(); navigate("/meetings"); }} className="btn-primary">Back to meetings</button>
                </div>
            </div>
        );
    }

    if (call.phase !== "in") {
        return (
            <div className="mx-auto grid max-w-5xl items-center gap-8 grid-cols-1 lg:grid-cols-[1.4fr_1fr]">
                <div>
                    <Tile name={call.user.fullName} user={call.user} stream={call.localStream} audio={call.mic} video={call.cam} self />
                    <div className="mt-4 flex justify-center gap-3">
                        <ControlButton on={call.mic} onClick={call.toggleMic} icon="mic" offIcon="mic_off" label={call.mic ? "Mute" : "Unmute"} />
                        <ControlButton on={call.cam} onClick={call.toggleCam} icon="videocam" offIcon="videocam_off" label={call.cam ? "Turn camera off" : "Turn camera on"} />
                    </div>
                </div>
                <div>
                    <p className="text-[13px] font-medium text-faint">Ready to join?</p>
                    <h1 className="mt-2 text-[30px] leading-tight font-semibold text-ink">{meeting.title}</h1>
                    <p className="mt-2 text-[15px] text-muted">Hosted by {meeting.isHost ? "you" : meeting.host.fullName}{meeting.project ? ` · ${meeting.project.name}` : ""}</p>
                    <p className="mt-1 text-[14.5px] text-faint">{meeting.live ? `${meeting.live} ${meeting.live === 1 ? "person is" : "people are"} in the call` : "Nobody's here yet"}</p>
                    {call.mediaError && <p className="mt-4 flex items-start gap-2 rounded-lg border border-warning/30 bg-warning/10 p-3 text-[14.5px] text-warning"><Icon name="warning" className="text-[20px]" />{call.mediaError}</p>}
                    <div className="mt-6 flex flex-wrap gap-2">
                        <button onClick={call.join} disabled={!call.connected || call.joining} className="btn-primary h-11 px-6"><Icon name="videocam" fill className="text-[18px]" />{!call.connected ? "Connecting…" : call.joining ? "Joining…" : "Join now"}</button>
                        {meeting.meetLink && <a href={meeting.meetLink} target="_blank" rel="noreferrer" className="btn-secondary h-11">Open in Google Meet</a>}
                    </div>
                    <p className="mt-4 text-[13.5px] text-faint">
                        Up to {limits.participants} people{limits.minutes ? ` · ${limits.minutes}-minute limit on the Starter plan` : " · no time limit"}. The call keeps running while you use other pages.
                    </p>
                </div>
            </div>
        );
    }

    const entries = Object.entries(call.peers);
    const count = entries.length + 1;
    const cols = count === 1 ? "grid-cols-1" : count <= 4 ? "md:grid-cols-2" : count <= 9 ? "md:grid-cols-3" : "md:grid-cols-4";
    const left = call.endsAt ? call.endsAt - now : null;

    return (
        <div className="flex h-[calc(100dvh-8rem)] min-h-[520px] flex-col gap-4 lg:flex-row">
            <div className="flex min-h-0 min-w-0 flex-1 flex-col">
                <header className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1">
                    <Badge tone="red"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-danger" />Live</Badge>
                    <h1 className="truncate text-[17px] font-semibold text-ink">{meeting.title}</h1>
                    <span className="text-[14px] text-faint">{count} in call · {formatClock(now - (call.startedAt || now))}</span>
                    <span className="ml-auto flex items-center gap-2">
                        {left !== null && <Badge tone={left < 5 * 60000 ? "amber" : ""} icon="timer">{formatClock(left)} left</Badge>}
                        <Link to="/dashboard" className="btn-ghost btn-sm" title="The call keeps running"><Icon name="open_in_new" className="text-[16px]" />Browse CollabOS</Link>
                    </span>
                </header>
                <div className={`grid min-h-0 flex-1 auto-rows-fr content-center gap-3 overflow-y-auto ${cols}`}>
                    <Tile name={call.user.fullName} user={call.user} stream={call.localStream} audio={call.mic} video={call.cam} screen={call.sharing} self />
                    {entries.map(([id, p]) => <Tile key={id} name={p.name} user={{ fullName: p.name, avatar: p.avatar }} stream={p.stream} audio={p.audio !== false} video={p.video !== false} screen={p.screen} />)}
                </div>
                <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
                    <ControlButton on={call.mic} onClick={call.toggleMic} icon="mic" offIcon="mic_off" label={call.mic ? "Mute" : "Unmute"} />
                    <ControlButton on={call.cam} onClick={call.toggleCam} icon="videocam" offIcon="videocam_off" label={call.cam ? "Turn camera off" : "Turn camera on"} />
                    <ControlButton on onClick={call.toggleShare} icon={call.sharing ? "cancel_presentation" : "present_to_all"} label={call.sharing ? "Stop sharing" : "Share screen"} />
                    <ControlButton on onClick={() => call.setChatOpen(!call.chatOpen)} icon="chat" label={call.chatOpen ? "Hide chat" : "Chat"} badge={call.unread} />
                    <ControlButton danger onClick={() => { call.leave(); navigate("/meetings"); call.reset(); }} icon="call_end" label="Leave call" />
                    {meeting.isHost && <button onClick={call.endForAll} className="btn-ghost btn-sm text-danger">End for everyone</button>}
                </div>
            </div>
            {call.chatOpen && <Chat call={call} />}
        </div>
    );
}
