const status = document.getElementById("offline-status");

async function registerSW() {
    if (!("serviceWorker" in navigator)) {
        status.textContent = "Offline storage unavailable";
        return;
    }
    try {
        const registration = await navigator.serviceWorker.register("/sw.js", {
            updateViaCache: "none",
        });
        function check() {
            const active = navigator.serviceWorker.controller;
            if (!active) return;
            const channel = new MessageChannel();
            channel.port1.onmessage = ({ data }) => {
                status.textContent = data ? "Ready offline" : "Offline setup incomplete";
                channel.port1.close();
            };
            active.postMessage("check-offline", [channel.port2]);
        }
        navigator.serviceWorker.addEventListener("controllerchange", check);
        const installing = registration.installing;
        function checkInstall() {
            if (installing.state === "redundant" && !registration.active) {
                status.textContent = "Offline setup failed. Reconnect and reload to retry.";
            }
        }
        if (installing) {
            installing.addEventListener("statechange", checkInstall);
            checkInstall();
        } else if (!registration.active && !registration.waiting) {
            status.textContent = "Offline setup failed. Reconnect and reload to retry.";
        }
        check();
    } catch (error) {
        status.textContent = "Offline setup unavailable";
        console.warn(error);
    }
}

window.addEventListener("load", registerSW, { once: true });
