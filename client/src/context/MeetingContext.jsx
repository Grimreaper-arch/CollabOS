import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { api } from "../api/client";
import { useAuth } from "./AuthContext";
import { useRealtime, useSocketEvent } from "./RealtimeContext";
import { useToast } from "./ToastContext";
import { PLAN_LIMIT_EVENT } from "../utils/plans";

// The video call engine. It lives in the app shell (not in the meeting page), so a call keeps
// running while you open other pages: camera, microphone and connections stay up, the others keep
// hearing and seeing you, and a small call window (components/CallDock.jsx) stays on screen.
// You leave a call only by pressing Leave, by closing the tab, or when the host ends it.
//
// How a WebRTC call is set up here:
//  1. You open your camera/microphone (getUserMedia).
//  2. On joining, the server replies with who is already in the room. The newcomer creates one
//     RTCPeerConnection per person and sends each an "offer" (SDP) through Socket.io.
//  3. Each of them answers. Both sides also trade ICE candidates (possible network routes).
//  4. Once connected, audio and video flow directly between the browsers, not through the server.

const MeetingContext = createContext(null);
const FALLBACK_ICE = [{ urls: "stun:stun.l.google.com:19302" }];
// A connection that stays "disconnected" this long is treated as gone (its owner closed the tab,
// lost the network...), so the others don't keep staring at a frozen picture.
const DROP_AFTER_MS = 12000;

export function MeetingProvider({ children }) {
    const { user } = useAuth();
    const { socket, connected } = useRealtime();
    const toast = useToast();

    const [roomId, setRoomId] = useState(null);
    const [details, setDetails] = useState(null);      // { meeting, iceServers, limits }
    const [detailsError, setDetailsError] = useState("");
    const [phase, setPhase] = useState("idle");        // idle → lobby → in → ended
    const [endReason, setEndReason] = useState("");
    const [mic, setMic] = useState(true);
    const [cam, setCam] = useState(true);
    const [sharing, setSharing] = useState(false);
    const [mediaError, setMediaError] = useState("");
    const [localStream, setLocalStream] = useState(null);
    const [peers, setPeers] = useState({});            // socketId → { name, avatar, userId, audio, video, screen, stream }
    const [chat, setChat] = useState([]);
    const [chatOpen, setChatOpenState] = useState(false);
    const [unread, setUnread] = useState(0);
    const [endsAt, setEndsAt] = useState(null);
    const [startedAt, setStartedAt] = useState(null);
    const [joining, setJoining] = useState(false);

    const pcs = useRef(new Map());          // socketId → RTCPeerConnection
    const pendingIce = useRef(new Map());   // socketId → candidates that arrived before the offer/answer
    const dropTimers = useRef(new Map());   // socketId → timer for a connection that went quiet
    const camStream = useRef(null);
    const screenTrack = useRef(null);
    const state = useRef({});               // latest values for socket handlers and cleanups
    state.current = { roomId, phase, mic, cam, sharing, chatOpen, details, socket };

    const iceServers = () => state.current.details?.iceServers || FALLBACK_ICE;
    const audioTrack = () => camStream.current?.getAudioTracks()[0] || null;
    const videoTrack = () => screenTrack.current || camStream.current?.getVideoTracks()[0] || null;
    const sendersOf = (kind) => [...pcs.current.values()].map((pc) => pc.getTransceivers().find((t) => t.receiver.track.kind === kind)?.sender).filter(Boolean);

    // ---------- Connections to the other people ----------

    const closePeer = useCallback((id) => {
        pcs.current.get(id)?.close();
        pcs.current.delete(id);
        pendingIce.current.delete(id);
        clearTimeout(dropTimers.current.get(id));
        dropTimers.current.delete(id);
        setPeers((prev) => { const next = { ...prev }; delete next[id]; return next; });
    }, []);

    const closeAllPeers = useCallback(() => [...pcs.current.keys()].forEach(closePeer), [closePeer]);

    const createPeer = useCallback((id, initiator) => {
        const pc = new RTCPeerConnection({ iceServers: iceServers() });
        pcs.current.set(id, pc);
        const sock = state.current.socket;
        pc.onicecandidate = (e) => e.candidate && sock?.emit("meet:signal", { to: id, data: { candidate: e.candidate } });
        pc.ontrack = (e) => {
            // Ignore tracks that arrive after the person already left (that used to bring back a frozen tile).
            if (pcs.current.get(id) !== pc) return;
            setPeers((prev) => {
                if (!prev[id]) return prev;
                const stream = prev[id].stream || new MediaStream();
                if (!stream.getTracks().includes(e.track)) stream.addTrack(e.track);
                return { ...prev, [id]: { ...prev[id], stream } };
            });
        };
        pc.onconnectionstatechange = () => {
            if (pcs.current.get(id) !== pc) return;
            clearTimeout(dropTimers.current.get(id));
            if (pc.connectionState === "failed") pc.restartIce?.();
            if (pc.connectionState === "disconnected" || pc.connectionState === "failed") {
                dropTimers.current.set(id, setTimeout(() => closePeer(id), DROP_AFTER_MS));
            }
            if (pc.connectionState === "closed") closePeer(id);
        };
        if (initiator) {
            // Always one audio and one video channel, so camera/screen can be swapped in later.
            pc.addTransceiver("audio", { direction: "sendrecv" }).sender.replaceTrack(audioTrack());
            pc.addTransceiver("video", { direction: "sendrecv" }).sender.replaceTrack(videoTrack());
            pc.createOffer()
                .then((offer) => pc.setLocalDescription(offer))
                .then(() => sock?.emit("meet:signal", { to: id, data: { description: pc.localDescription } }))
                .catch((e) => console.error("Offer failed", e));
        }
        return pc;
    }, [closePeer]); // eslint-disable-line react-hooks/exhaustive-deps

    useSocketEvent("meet:signal", async ({ from, data }) => {
        if (state.current.phase !== "in") return;
        try {
            if (data.description) {
                const pc = pcs.current.get(from) || createPeer(from, false);
                await pc.setRemoteDescription(data.description);
                if (data.description.type === "offer") {
                    for (const t of pc.getTransceivers()) {
                        t.direction = "sendrecv";
                        await t.sender.replaceTrack(t.receiver.track.kind === "audio" ? audioTrack() : videoTrack());
                    }
                    await pc.setLocalDescription(await pc.createAnswer());
                    socket.emit("meet:signal", { to: from, data: { description: pc.localDescription } });
                }
                for (const candidate of pendingIce.current.get(from) || []) await pc.addIceCandidate(candidate);
                pendingIce.current.delete(from);
            } else if (data.candidate) {
                const pc = pcs.current.get(from);
                if (pc?.remoteDescription) await pc.addIceCandidate(data.candidate);
                else pendingIce.current.set(from, [...(pendingIce.current.get(from) || []), data.candidate]);
            }
        } catch (e) {
            console.error("Signalling error", e);
        }
    });

    useSocketEvent("meet:peer-joined", ({ socketId, ...peer }) => {
        if (state.current.phase !== "in") return;
        setPeers((prev) => ({ ...prev, [socketId]: { ...prev[socketId], ...peer } }));
        toast.info(`${peer.name} joined the call`);
    });
    useSocketEvent("meet:peer-left", ({ socketId }) => closePeer(socketId));
    useSocketEvent("meet:peer-state", ({ socketId, ...patch }) => setPeers((prev) => (prev[socketId] ? { ...prev, [socketId]: { ...prev[socketId], ...patch } } : prev)));
    useSocketEvent("meet:limits", ({ endsAt: until }) => setEndsAt(until ? new Date(until).getTime() : null));
    useSocketEvent("meet:chat", (message) => {
        if (state.current.phase !== "in") return;
        setChat((prev) => [...prev, message]);
        if (message.userId !== user._id && !state.current.chatOpen) {
            setUnread((n) => n + 1);
            toast.info(`${message.from} in the call`, message.text);
        }
    });
    useSocketEvent("meet:ended", ({ reason }) => finish(reason, false));

    // ---------- Camera, microphone and screen ----------

    const startMedia = useCallback(async () => {
        if (camStream.current) return;
        setMediaError("");
        for (const constraints of [{ audio: true, video: { width: 1280, height: 720 } }, { audio: true, video: false }]) {
            try {
                const stream = await navigator.mediaDevices.getUserMedia(constraints);
                camStream.current = stream;
                setLocalStream(stream);
                setMic(true);
                setCam(Boolean(constraints.video));
                if (!constraints.video) setMediaError("No camera found. You can still join with audio.");
                return;
            } catch { /* try the next option */ }
        }
        setMic(false);
        setCam(false);
        setMediaError("Camera and microphone are blocked. Allow them in the browser's address bar, or join to watch and listen.");
    }, []);

    const stopMedia = useCallback(() => {
        camStream.current?.getTracks().forEach((t) => t.stop());
        camStream.current = null;
        screenTrack.current?.stop();
        screenTrack.current = null;
        setLocalStream(null);
        setSharing(false);
    }, []);

    const toggleMic = () => {
        const next = !mic;
        if (audioTrack()) audioTrack().enabled = next;
        setMic(next);
        socket?.emit("meet:state", { audio: next });
    };
    const toggleCam = () => {
        const track = camStream.current?.getVideoTracks()[0];
        if (!track) return toast.error("No camera", "Your browser didn't give access to a camera.");
        const next = !cam;
        track.enabled = next;
        setCam(next);
        socket?.emit("meet:state", { video: next });
    };
    const stopShare = useCallback(() => {
        screenTrack.current?.stop();
        screenTrack.current = null;
        sendersOf("video").forEach((s) => s.replaceTrack(camStream.current?.getVideoTracks()[0] || null));
        setSharing(false);
        setLocalStream(camStream.current);
        state.current.socket?.emit("meet:state", { screen: false });
    }, []); // eslint-disable-line react-hooks/exhaustive-deps
    const toggleShare = async () => {
        if (sharing) return stopShare();
        try {
            const display = await navigator.mediaDevices.getDisplayMedia({ video: true });
            const track = display.getVideoTracks()[0];
            screenTrack.current = track;
            track.onended = stopShare;
            sendersOf("video").forEach((s) => s.replaceTrack(track));
            setSharing(true);
            setLocalStream(new MediaStream([track, ...(camStream.current?.getAudioTracks() || [])]));
            socket?.emit("meet:state", { screen: true });
        } catch { /* the user cancelled the screen picker */ }
    };

    // ---------- Joining and leaving ----------

    // The meeting page calls this: loads the meeting and turns the camera on for the preview.
    const prepare = useCallback(async (id) => {
        if (state.current.phase === "in" && state.current.roomId === id) return;
        if (state.current.phase === "in") return; // in another call: the page offers to switch
        setRoomId(id);
        setDetails(null);
        setDetailsError("");
        setEndReason("");
        setPhase("lobby");
        try {
            setDetails(await api(`/meetings/room/${id}`));
        } catch (e) {
            setDetailsError(e.message);
            return;
        }
        await startMedia();
    }, [startMedia]);

    // The lobby was closed without joining: turn the camera off again.
    const cancelLobby = useCallback(() => {
        if (state.current.phase !== "lobby") return;
        stopMedia();
        setPhase("idle");
        setRoomId(null);
    }, [stopMedia]);

    // Sends "meet:join" and connects to everyone already there. Also used to rejoin after the
    // live connection dropped and came back (the server then sees a new connection).
    const enterRoom = useCallback((id) => new Promise((resolve) => {
        const sock = state.current.socket;
        sock.emit("meet:join", { roomId: id }, (reply) => {
            if (reply?.error) {
                if (reply.code === "PLAN_LIMIT") window.dispatchEvent(new CustomEvent(PLAN_LIMIT_EVENT, { detail: reply.error }));
                toast.error("Couldn't join", reply.error);
                return resolve(false);
            }
            setEndsAt(reply.endsAt ? new Date(reply.endsAt).getTime() : null);
            setStartedAt(reply.startedAt ? new Date(reply.startedAt).getTime() : Date.now());
            sock.emit("meet:state", { audio: state.current.mic, video: state.current.cam, screen: state.current.sharing });
            setPeers(Object.fromEntries(reply.peers.map(({ socketId, ...peer }) => [socketId, peer])));
            reply.peers.forEach(({ socketId }) => createPeer(socketId, true));
            resolve(true);
        });
    }), [createPeer, toast]);

    const join = async () => {
        if (!socket || !roomId || joining) return;
        setJoining(true);
        setPhase("in"); // set first so offers arriving during the join are accepted
        state.current.phase = "in";
        const ok = await enterRoom(roomId);
        setJoining(false);
        if (!ok) setPhase("lobby");
    };

    const finish = useCallback((reason = "", tellServer = true) => {
        if (state.current.phase !== "in" && state.current.phase !== "lobby") return;
        if (tellServer) state.current.socket?.emit("meet:leave");
        closeAllPeers();
        stopMedia();
        setEndReason(reason);
        setChat([]);
        setUnread(0);
        setChatOpenState(false);
        setEndsAt(null);
        setPhase("ended");
    }, [closeAllPeers, stopMedia]);

    const leave = () => finish("");
    const endForAll = () => socket?.emit("meet:end");
    const reset = () => { setPhase("idle"); setRoomId(null); setDetails(null); setEndReason(""); };

    const sendChat = (text) => {
        const clean = text.trim();
        if (clean && phase === "in") socket?.emit("meet:chat", { text: clean });
    };
    const setChatOpen = (open) => {
        setChatOpenState(open);
        if (open) setUnread(0);
    };

    // The live connection dropped and came back while in a call: rejoin so chat, video and the
    // participant list keep working (the server drops the old, dead connection).
    const wasConnected = useRef(connected);
    useEffect(() => {
        const reconnected = connected && !wasConnected.current;
        wasConnected.current = connected;
        if (reconnected && state.current.phase === "in" && state.current.roomId) {
            closeAllPeers();
            enterRoom(state.current.roomId);
        }
    }, [connected, closeAllPeers, enterRoom]);

    // Switching organization opens a new live connection; the call belonged to the old one, so end it.
    const lastSocket = useRef(socket);
    useEffect(() => {
        if (lastSocket.current && socket !== lastSocket.current && state.current.phase === "in") finish("You switched organization, so you left the call.", false);
        lastSocket.current = socket;
    }, [socket, finish]);

    // Closing the tab leaves the call straight away (the server also notices the lost connection).
    useEffect(() => {
        const onUnload = () => { if (state.current.phase === "in") state.current.socket?.emit("meet:leave"); };
        window.addEventListener("pagehide", onUnload);
        return () => window.removeEventListener("pagehide", onUnload);
    }, []);

    // Signing out or switching organization ends the call.
    useEffect(() => () => {
        if (state.current.phase === "in") state.current.socket?.emit("meet:leave");
        pcs.current.forEach((pc) => pc.close());
        camStream.current?.getTracks().forEach((t) => t.stop());
        screenTrack.current?.stop();
    }, []);

    // A fresh object every render, so every button always acts on the current state.
    const value = {
        roomId, details, detailsError, phase, endReason, mic, cam, sharing, mediaError, localStream, peers, chat, chatOpen, unread,
        endsAt, startedAt, joining, connected, user,
        prepare, cancelLobby, join, leave, endForAll, reset, toggleMic, toggleCam, toggleShare, sendChat, setChatOpen
    };

    return (
        <MeetingContext.Provider value={value}>
            {children}
            {/* Everyone's sound plays from here, so it keeps playing on every page. */}
            {phase === "in" && Object.entries(peers).map(([id, p]) => p.stream && <PeerAudio key={id} stream={p.stream} />)}
        </MeetingContext.Provider>
    );
}

function PeerAudio({ stream }) {
    const ref = useRef(null);
    useEffect(() => {
        if (ref.current && ref.current.srcObject !== stream) ref.current.srcObject = stream;
    }, [stream]);
    return <audio ref={ref} autoPlay className="hidden" />;
}

export const useMeeting = () => useContext(MeetingContext);
