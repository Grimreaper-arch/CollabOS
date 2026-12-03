import { useEffect } from "react";

// Sets the browser tab title for pages outside the main app layout: "Sign in · CollabOS".
export default function usePageTitle(title) {
    useEffect(() => {
        document.title = title ? `${title} · CollabOS` : "CollabOS";
    }, [title]);
}
