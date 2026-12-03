import { Link, useLocation, useNavigate } from "react-router-dom";
import { useMeeting } from "../context/MeetingContext";
import { ControlButton, Tile, formatClock, useNow } from "../pages/MeetingRoom";
import { Icon } from "./ui";

// The small call window shown on every other page while you're in a call: who's talking, the call
// clock, and buttons to mute, turn the camera off, open the chat, go back to the call or leave.
export default function CallDock() {
    const call = useMeeting();
    const location = useLocation();
    const navigate = useNavigate();
    const active = call.phase === "in" && call.details;
    const onCallPage = location.pathname === `/meet/${call.roomId}`;
    const now = useNow(active && !onCallPage);
    if (!active || onCallPage) return null;

    const peers = Object.values(call.peers);
    // Show someone sharing their screen first, then anyone with a camera on, then yourself.
    const featured = peers.find((p) => p.screen) || peers.find((p) => p.video !== false && p.stream) || null;
    const back = `/meet/${call.roomId}`;
    const left = call.endsAt ? call.endsAt - now : null;

    // On Messages and Code the assistant button sits higher (above the message box), so the dock does too.
    const lifted = /^\/(messages|code)/.test(location.pathname);

    return (
        <div className={`fixed right-4 z-40 ${lifted ? "bottom-40" : "bottom-24"} w-[min(300px,calc(100vw-2rem))] animate-slide-up sm:right-6`} role="region" aria-label="Call in progress">
            <div className="floating overflow-hidden">
                <button onClick={() => navigate(back)} className="group relative block aspect-video w-full" aria-label="Return to the call">
                    {featured
                        ? <Tile name={featured.name} user={{ fullName: featured.name, avatar: featured.avatar }} stream={featured.stream} audio={featured.audio !== false} video={featured.video !== false} screen={featured.screen} compact />
                        : <Tile name={call.user.fullName} user={call.user} stream={call.localStream} audio={call.mic} video={call.cam} screen={call.sharing} self compact />}
                    <span className="absolute inset-0 flex items-center justify-center bg-black/45 text-[14px] font-medium text-white opacity-0 transition-opacity group-hover:opacity-100">
                        <Icon name="open_in_full" className="mr-1.5 text-[18px]" />Return to call
                    </span>
                    <span className="absolute top-2 left-2 flex items-center gap-1.5 rounded-md bg-black/60 px-1.5 py-0.5 text-[12px] font-medium text-white">
                        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-danger" />{formatClock(now - (call.startedAt || now))}
                    </span>
                    {left !== null && <span className="absolute top-2 right-2 rounded-md bg-black/60 px-1.5 py-0.5 text-[12px] text-warning tabular-nums">{formatClock(left)} left</span>}
                </button>
                <div className="px-3 pt-2.5">
                    <Link to={back} className="block truncate text-[14px] font-semibold text-ink hover:text-accent">{call.details.meeting.title}</Link>
                    <p className="text-[12.5px] text-faint">{peers.length + 1} in call{featured ? ` · ${featured.name.split(" ")[0]} on screen` : ""}</p>
                </div>
                <div className="flex items-center justify-between gap-1.5 px-3 pt-2 pb-3">
                    <ControlButton small on={call.mic} onClick={call.toggleMic} icon="mic" offIcon="mic_off" label={call.mic ? "Mute" : "Unmute"} />
                    <ControlButton small on={call.cam} onClick={call.toggleCam} icon="videocam" offIcon="videocam_off" label={call.cam ? "Turn camera off" : "Turn camera on"} />
                    <ControlButton small on onClick={() => { call.setChatOpen(true); navigate(back); }} icon="chat" label="Open chat" badge={call.unread} />
                    <ControlButton small on onClick={() => navigate(back)} icon="open_in_full" label="Return to call" />
                    <ControlButton small danger onClick={() => { call.leave(); call.reset(); }} icon="call_end" label="Leave call" />
                </div>
            </div>
        </div>
    );
}
