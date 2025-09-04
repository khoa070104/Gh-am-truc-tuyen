class TextImprover {
    constructor(apiKey) {
        this.apiKey = apiKey;
        this.checkInterval = 60000; // 1 phút
        this.isChecking = false;
        this.lastCheck = 0;
        this.intervalId = null;
        this.lastCheckedText = '';
        this.approvedIndex = 0; // số ký tự đầu đã được kiểm tra
        this.autoApply = false; // tự động áp dụng sửa đổi
    }

    async init() {
        // Khởi tạo Gemini
        if (!this.apiKey) {
            console.warn('Chưa cung cấp Gemini API key');
            return;
        }
        
        // Bắt đầu kiểm tra định kỳ
        this.startPeriodicCheck();
    }

    async startPeriodicCheck() {
        this.stopPeriodicCheck();
        // Kiểm tra ngay lần đầu, sau đó lặp lại mỗi 1 phút
        this.checkText();
        this.intervalId = setInterval(() => this.checkText(), this.checkInterval);
    }

    stopPeriodicCheck() {
        if (this.intervalId) {
            clearInterval(this.intervalId);
            this.intervalId = null;
        }
    }

    async checkText() {
        if (this.isChecking) return;
        
        const editor = document.getElementById('editor');
        const currentTextRaw = editor.value;
        const currentText = currentTextRaw; // giữ nguyên để tính chỉ số

        // Không có gì để kiểm tra
        if (!currentText || currentText.length <= this.approvedIndex) return;

        // Nếu người dùng xóa bớt, điều chỉnh approvedIndex
        if (this.approvedIndex > currentText.length) {
            this.approvedIndex = currentText.length;
        }

        // Chỉ gửi phần mới (gia tăng)
        const segment = currentText.slice(this.approvedIndex).trim();
        if (!segment) return;

        this.isChecking = true;
        const statusEl = document.getElementById('status');
        statusEl.innerText = 'Đang kiểm tra chính tả...';

        try {
            const response = await this.callGeminiAPI(segment);
            const corrected = this.handleGeminiResponse(response, segment);
            // Cập nhật mốc đã duyệt (nếu không auto-apply và không bấm áp dụng, vẫn coi là đã kiểm tra)
            if (!this.autoApply) {
                this.lastCheckedText = currentText;
                this.approvedIndex = Math.min(currentText.length, this.approvedIndex + segment.length);
            } else {
                this.lastCheckedText = document.getElementById('editor').value;
            }
        } catch (error) {
            console.error('Lỗi khi kiểm tra văn bản:', error);
            statusEl.innerText = 'Không thể kiểm tra chính tả: ' + error.message;
        } finally {
            this.isChecking = false;
        }
    }

    async callGeminiAPI(text) {
        // Sử dụng model mới, nhanh và kinh tế cho nhiệm vụ sửa chính tả
        const API_URL = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent';
        
        const prompt = `
        Hãy kiểm tra và sửa lỗi chính tả trong đoạn văn bản tiếng Việt sau:
        "${text}"
        
        Yêu cầu:
        1. Sửa lỗi chính tả, dấu câu
        2. Đảm bảo tính mạch lạc của văn bản
        3. Chỉ trả về văn bản đã sửa, không giải thích
        4. Đoạn văn bản đó liên quan đến việc dạy lập trình hoặc là dạy tiếng Nhật, nên vui lòng đảm bảo ngữ cảnh được ổn nhất
        `;

        const response = await fetch(`${API_URL}?key=${this.apiKey}`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                contents: [{
                    role: 'user',
                    parts: [{ text: prompt }]
                }]
            })
        });

        if (!response.ok) {
            let detail = 'Lỗi khi gọi Gemini API';
            try {
                const err = await response.json();
                if (err && err.error && err.error.message) detail = err.error.message;
            } catch (_) { /* ignore */ }
            throw new Error(detail);
        }

        return await response.json();
    }

    handleGeminiResponse(response, sentSegment = '') {
        try {
            const correctedText = response?.candidates?.[0]?.content?.parts?.[0]?.text || '';
            const editor = document.getElementById('editor');
            const statusEl = document.getElementById('status');

            if (!correctedText) {
                statusEl.innerText = 'Kiểm tra xong.';
                return '';
            }

            if (this.autoApply) {
                // Chỉ thay phần đuôi đã gửi
                const before = editor.value.slice(0, this.approvedIndex);
                editor.value = before + correctedText;
                this.approvedIndex = editor.value.length;
                statusEl.innerText = 'Đã tự động áp dụng sửa chính tả.';
            } else {
                // Tạo nút để áp dụng sửa đổi
                const applyBtn = document.createElement('button');
                applyBtn.className = 'btn secondary';
                applyBtn.style.marginLeft = '10px';
                applyBtn.textContent = '✓ Áp dụng sửa đổi';
                applyBtn.onclick = () => {
                    const before = editor.value.slice(0, this.approvedIndex);
                    editor.value = before + correctedText;
                    this.approvedIndex = editor.value.length;
                    statusEl.innerText = 'Đã áp dụng sửa đổi chính tả.';
                    applyBtn.remove();
                };
                // Hiển thị thông báo và nút
                statusEl.innerText = 'Đã kiểm tra xong - có đề xuất sửa đổi.';
                statusEl.appendChild(applyBtn);
            }
            return correctedText;
        } catch (error) {
            console.error('Lỗi khi xử lý phản hồi:', error);
            return '';
        }
    }

    setAutoApply(flag) {
        this.autoApply = !!flag;
    }
}

// Export class ra window để dùng ở nơi khác (không khởi tạo mặc định)
window.TextImprover = TextImprover;
