import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Icon } from "../components/ui";

const ConfirmContext = createContext(null);

// "Are you sure?" questions shown inside CollabOS instead of the browser's own pop-up.
// Usage:
//   const confirm = useConfirm();
//   if (!(await confirm({ title: "Delete this file?", message: "…", confirmLabel: "Delete", danger: true }))) return;
// Resolves true when confirmed, false when cancelled (Cancel, Escape or a click outside).
export function ConfirmProvider({ children }) {
    const [request, setRequest] = useState(null);
    const confirmButton = useRef(null);

    const confirm = useCallback((options) => new Promise((resolve) => {
        setRequest((current) => {
            current?.resolve(false); // a new question replaces one still open
            return { ...(typeof options === "string" ? { title: options } : options), resolve };
        });
    }), []);

    const close = useCallback((answer) => {
        setRequest((current) => {
            current?.resolve(answer);
            return null;
        });
    }, []);

    useEffect(() => {
        if (!request) return;
        const restore = document.activeElement;
        confirmButton.current?.focus();
        const onKey = (e) => {
            if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(false); }
        };
        document.addEventListener("keydown", onKey, true);
        return () => {
            document.removeEventListener("keydown", onKey, true);
            restore?.focus?.();
        };
    }, [request, close]);

    const { title, message, confirmLabel = "Confirm", cancelLabel = "Cancel", danger = false, icon } = request || {};

    return (
        <ConfirmContext.Provider value={confirm}>
            {children}
            {request && createPortal(
                <div
                    className="fixed inset-0 z-[80] flex animate-fade-in items-center justify-center bg-[#03070899] p-4 backdrop-blur-[3px]"
                    onMouseDown={(e) => e.target === e.currentTarget && close(false)}
                >
                    <div role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" aria-describedby={message ? "confirm-message" : undefined}
                        className="floating w-full max-w-[420px] animate-slide-up bg-panel p-5">
                        <div className="flex gap-3.5">
                            <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${danger ? "bg-danger/12 text-danger" : "bg-accent/12 text-accent"}`}>
                                <Icon name={icon || (danger ? "warning" : "help")} className="text-[21px]" />
                            </span>
                            <div className="min-w-0 pt-1">
                                <h2 id="confirm-title" className="text-[17px] leading-snug font-semibold text-ink">{title}</h2>
                                {message && <p id="confirm-message" className="mt-1.5 text-[14.5px] leading-relaxed text-muted">{message}</p>}
                            </div>
                        </div>
                        <div className="mt-5 flex justify-end gap-2">
                            <button type="button" className="btn-secondary" onClick={() => close(false)}>{cancelLabel}</button>
                            <button type="button" ref={confirmButton} className={danger ? "btn bg-danger font-semibold text-white hover:brightness-110" : "btn-primary"} onClick={() => close(true)}>{confirmLabel}</button>
                        </div>
                    </div>
                </div>,
                document.body
            )}
        </ConfirmContext.Provider>
    );
}

export const useConfirm = () => useContext(ConfirmContext);
