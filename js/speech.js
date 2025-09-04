// Feature detection
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
const statusEl = document.getElementById('status');
const editor = document.getElementById('editor');
const btnStart = document.getElementById('btnStart');
const btnStop = document.getElementById('btnStop');
const btnClear = document.getElementById('btnClear');
const btnCopy = document.getElementById('btnCopy');
const btnDownloadTxt = document.getElementById('btnDownloadTxt');
const btnInsertTime = document.getElementById('btnInsertTime');
const btnDownloadVTT = document.getElementById('btnDownloadVTT');
const langSel = document.getElementById('lang');
const modeSel = document.getElementById('mode');
const punctSel = document.getElementById('autopunct');
const autocheckSel = document.getElementById('autocheck');
const geminiKeyInput = document.getElementById('geminiKey');
const autoapplySel = document.getElementById('autoapply');

let recognition;
let listening = false;
let startedAt = null; // for rough timestamps
let userStopped = false; // phân biệt dừng do người dùng hay bất ngờ

// Cảnh báo & thông điệp
const ALERT_MSG_UNEXPECTED_STOP = 'Ghi âm đã dừng bất ngờ. Nhấn "Bắt đầu" để tiếp tục.';
const STATUS_COPIED = 'Đã copy vào clipboard.';

function playAlertBeep() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = 880;
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.15, ctx.currentTime + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.25);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.26);
  } catch (_) { /* ignore */ }
}

function ensureRecognition(){
  if(!SR){
    alert('Trình duyệt không hỗ trợ Web Speech API. Vui lòng dùng Chrome/Edge mới.');
    return null;
  }
  const r = new SR();
  r.lang = langSel.value || 'vi-VN';
  r.continuous = true; // we handle modes manually
  r.interimResults = true;
  return r;
}

function normalizePunctuation(text) {
  // Vietnamese voice hints -> punctuation
  // Replace common spoken punctuation words
  const repl = [
    [/\b(chấm|dấu chấm)\b/gi, '.'],
    [/\b(phẩy|dấu phẩy|phẩy phẩy)\b/gi, ','],
    [/\b(hai chấm|dấu hai chấm)\b/gi, ':'],
    [/\b(chấm hỏi|dấu hỏi)\b/gi, '?'],
    [/\b(chấm than|dấu chấm than|dấu than)\b/gi, '!'],
    [/\b(xuống dòng|xuống hàng|dòng mới)\b/gi, '\n'],
    [/\b(mở ngoặc)\b/gi, '('],
    [/\b(đóng ngoặc)\b/gi, ')'],
    [/\s+(\.|,|\?|!|:|;)/g, '$1'], // trim space before punctuation
  ];
  let out = text;
  repl.forEach(([re, v]) => { out = out.replace(re, v); });

  // Simple auto-capitalize sentences (avoid Unicode property escapes for wider support)
  out = out.replace(/(^|[\n\.\!\?]\s+)(.)/g, (m, p1, p2) => {
    const isLetter = p2.toLowerCase() !== p2.toUpperCase();
    return p1 + (isLetter ? p2.toLocaleUpperCase('vi-VN') : p2);
  });
  return out;
}

function appendText(txt) {
  const atEnd = editor.selectionStart === editor.selectionEnd && editor.selectionStart === editor.value.length;
  editor.value += txt;
  if (atEnd) { editor.scrollTop = editor.scrollHeight; }
}

function onResult(e){
  let finalChunk = '';
  let interimChunk = '';
  for(let i = e.resultIndex; i < e.results.length; i++){
    const res = e.results[i];
    const transcript = res[0].transcript;
    if(res.isFinal){
      finalChunk += transcript + ' ';
    } else {
      interimChunk += transcript + ' ';
    }
  }

  // apply punctuation only to final chunks (less jitter)
  if(finalChunk){
    const text = (punctSel.value === 'on') ? normalizePunctuation(finalChunk) : finalChunk;
    appendText(text);
  }

  // show interim in status area
  if(interimChunk){
    statusEl.innerText = 'Nghe… (tạm thời): ' + interimChunk.slice(0,180) + (interimChunk.length>180?'…':'');
  }
}

function onEnd(){
  listening = false;
  btnStart.disabled = false;
  btnStop.disabled = true;
  statusEl.innerText = 'Đã dừng.';
  if(recognition){ recognition.onresult = null; recognition.onend = null; }
}

function start(){
  if(listening) return;
  recognition = ensureRecognition();
  if(!recognition) return;
  recognition.lang = langSel.value;
  recognition.onresult = onResult;
  recognition.onend = () => {
    // In live mode, auto-restart to keep continuous capture stable
    if(modeSel.value === 'live' && listening){ recognition.start(); }
    else {
      onEnd();
      if(!userStopped){
        playAlertBeep();
        alert(ALERT_MSG_UNEXPECTED_STOP);
      }
      userStopped = false;
    }
  };
  recognition.onerror = (e) => {
    statusEl.innerText = 'Lỗi: ' + (e.error || 'không rõ');
    if(listening && !userStopped){
      playAlertBeep();
    }
  };
  recognition.start();
  listening = true;
  startedAt = startedAt ?? Date.now();
  btnStart.disabled = true;
  btnStop.disabled = false;
  statusEl.innerText = 'Đang nghe… nói "chấm / phẩy / xuống dòng" để thêm dấu.';
}

function stop(){
  if(recognition && listening){
    listening = false;
    userStopped = true;
    recognition.stop();
  }
}

// Rough VTT builder: splits text by newlines or sentence ends every ~7s
function buildVTT() {
  const text = editor.value.trim();
  if (!text) { return 'WEBVTT\n\n'; }
  const chunks = text
    .replace(/([\.\?\!])\s+/g, '$1\n')
    .split(/\n+/)
    .map(s => s.trim())
    .filter(Boolean);

  const base = startedAt || Date.now();
  const secsPerChunk = 7; // heuristic
  let out = 'WEBVTT\n\n';
  chunks.forEach((line, i) => {
    const start = i * secsPerChunk;
    const end = (i + 1) * secsPerChunk;
    const fmt = s => new Date(s * 1000).toISOString().substring(11, 23).replace('.', ',');
    out += `${fmt(start)} --> ${fmt(end)}\n${line}\n\n`;
  });
  return out;
}

function download(filename, content) {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}

// UI handlers
btnStart.addEventListener('click', start);
btnStop.addEventListener('click', stop);
btnClear.addEventListener('click', () => { editor.value = ''; startedAt = Date.now(); });
btnCopy.addEventListener('click', async () => {
  await navigator.clipboard.writeText(editor.value);
  statusEl.innerText = STATUS_COPIED;
});
btnDownloadTxt.addEventListener('click', () => download('transcript.txt', editor.value));
btnInsertTime.addEventListener('click', () => {
  const t = ((Date.now() - (startedAt || Date.now())) / 1000) | 0;
  const h = String(Math.floor(t / 3600)).padStart(2, '0');
  const m = String(Math.floor((t % 3600) / 60)).padStart(2, '0');
  const s = String(t % 60).padStart(2, '0');
  appendText(`\n[${h}:${m}:${s}] `);
});
btnDownloadVTT.addEventListener('click', () => download('captions.vtt', buildVTT()));

// Hotkey: Ctrl + Space chỉ để Start (không Stop)
window.addEventListener('keydown', (e) => {
  if (e.ctrlKey && e.code === 'Space') {
    e.preventDefault();
    if (!listening) start();
  }
});

// Khởi tạo text improver khi có API key
geminiKeyInput.addEventListener('change', () => {
  const key = geminiKeyInput.value.trim();
  if (key) {
    window.textImprover?.stopPeriodicCheck?.();
    window.textImprover = new TextImprover(key);
    // đồng bộ auto apply hiện tại
    window.textImprover.setAutoApply(autoapplySel?.value === 'on');
    window.textImprover.init();
    localStorage.setItem('geminiKey', key);
  }
});

// Khôi phục API key từ localStorage nếu có
const savedKey = localStorage.getItem('geminiKey');
if (savedKey) {
  geminiKeyInput.value = savedKey;
  window.textImprover?.stopPeriodicCheck?.();
  window.textImprover = new TextImprover(savedKey);
  window.textImprover.setAutoApply(autoapplySel?.value === 'on');
  window.textImprover.init();
}

// Bật/tắt tự động kiểm tra
autocheckSel.addEventListener('change', () => {
  if (!window.textImprover) {
    alert('Vui lòng nhập Gemini API key trước khi bật tính năng này.');
    autocheckSel.value = 'off';
    return;
  }
  if (autocheckSel.value === 'on') {
    window.textImprover.startPeriodicCheck();
  } else {
    window.textImprover.stopPeriodicCheck();
  }
});

// Bật/tắt tự động áp dụng
autoapplySel.addEventListener('change', () => {
  if (!window.textImprover) return;
  window.textImprover.setAutoApply(autoapplySel.value === 'on');
});
