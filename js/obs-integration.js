// OBS Integration helpers
class OBSIntegration {
    constructor() {
        this.isOBS = false;
        this.checkOBSMode();
    }

    checkOBSMode() {
        // Kiểm tra xem có đang chạy trong OBS WebView không
        try {
            this.isOBS = window.chrome && window.chrome.webview && window.obsInterface;
        } catch (e) {
            this.isOBS = false;
        }
    }

    setupAutoStart() {
        if (!this.isOBS) return;

        // Override start/stop functions
        const originalStart = window.start;
        const originalStop = window.stop;

        window.start = () => {
            // Auto select settings phù hợp cho OBS
            document.getElementById('mode').value = 'live';
            document.getElementById('autopunct').value = 'on';
            document.getElementById('autocheck').value = 'on';
            
            // Bắt đầu recognition
            originalStart();
        };

        window.stop = () => {
            originalStop();
            
            // Convert to VTT format
            return buildVTT();
        };
    }
}

// Initialize
window.obsIntegration = new OBSIntegration();
window.addEventListener('DOMContentLoaded', () => {
    window.obsIntegration.setupAutoStart();
});
