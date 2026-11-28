const socket = io();
const $ = id => document.getElementById(id);
const messagesEl = $("messages");
let adminLoggedIn = false;
let muted = false;
let unread = 0;
let myName = localStorage.getItem("chatNickname") || "访客";
$("nickname").value = myName;
socket.emit("user:hello", myName);

function setFavicon(hasUnread) {
  const svg = hasUnread
    ? '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="16" fill="#718ce2"/><path d="M15 39a14 14 0 0 1 4-27 18 18 0 0 1 34 8 11 11 0 0 1-2 22H18z" fill="white"/><circle cx="49" cy="15" r="13" fill="#f04452" stroke="white" stroke-width="3"/></svg>'
    : '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="16" fill="#718ce2"/><path d="M15 39a14 14 0 0 1 4-27 18 18 0 0 1 34 8 11 11 0 0 1-2 22H18z" fill="white"/></svg>';
  $("favicon").href = "data:image/svg+xml," + encodeURIComponent(svg);
}
function updateUnread() {
  document.title = unread ? `(${unread}) 软软聊天室` : "软软聊天室";
  setFavicon(unread > 0);
}
function requestNotifications() {
  if (!("Notification" in window)) return;
  Notification.requestPermission().then(permission => {
    $("status").textContent = permission === "granted" ? "浏览器通知已开启" : "未允许浏览器通知";
  });
}
$("notifyBtn").onclick = requestNotifications;
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) { unread = 0; updateUnread(); }
});
window.addEventListener("focus", () => { unread = 0; updateUnread(); });

$("saveName").onclick = () => {
  myName = $("nickname").value.trim().slice(0,24) || "访客";
  $("nickname").value = myName;
  localStorage.setItem("chatNickname", myName);
  socket.emit("user:hello", myName);
  $("status").textContent = "昵称已保存";
};

function addMessage(m, isNew = false) {
  const empty = messagesEl.querySelector(".welcome");
  if (empty) empty.remove();
  const wrap = document.createElement("div");
  wrap.className = "bubble" + (m.nickname === myName ? " mine" : "");
  const meta = document.createElement("div");
  meta.className = "meta";
  meta.textContent = m.nickname || "访客";
  const body = document.createElement("div");
  body.className = "body";
  if (m.content) body.textContent = m.content;
  if (m.image) {
    const img = document.createElement("img");
    img.src = m.image; img.alt = "聊天图片"; img.loading = "lazy";
    body.appendChild(img);
  }
  const time = document.createElement("div");
  time.className = "time"; time.textContent = new Date(m.time || Date.now()).toLocaleString();
  wrap.append(meta, body, time); messagesEl.appendChild(wrap);
  messagesEl.scrollTop = messagesEl.scrollHeight;

  if (isNew && m.nickname !== myName) {
    if (document.hidden || !document.hasFocus()) {
      unread++; updateUnread();
      if ("Notification" in window && Notification.permission === "granted") {
        const note = new Notification(`${m.nickname} 发来新消息`, { body: m.content || "发送了一张图片", tag: m.id });
        note.onclick = () => { window.focus(); note.close(); };
      }
    }
  }
}
socket.on("history", list => {
  messagesEl.innerHTML = "";
  if (!list.length) {
    const w = document.createElement("div"); w.className = "welcome"; w.textContent = "欢迎来到聊天室 ☁️"; messagesEl.appendChild(w);
  } else list.forEach(m => addMessage(m, false));
});
socket.on("chat:new", m => addMessage(m, true));
socket.on("chat:error", data => { $("status").textContent = data.message; });
socket.on("user:muted", data => { muted = true; $("status").textContent = data.minutes ? `你已被禁言 ${data.minutes} 分钟` : "你已被管理员禁言"; });
socket.on("user:unmuted", () => { muted = false; $("status").textContent = "禁言已解除"; });
socket.on("admin:action-result", result => { $("adminStatus").textContent = result.message; });
socket.on("admin:poke", data => {
  const n = document.createElement("div"); n.className = "welcome";
  n.textContent = "👉 " + (data.target === "所有人" ? "管理员戳了戳所有人" : "管理员戳了戳 " + data.target);
  messagesEl.appendChild(n); messagesEl.scrollTop = messagesEl.scrollHeight;
});
function send() {
  const content = $("messageInput").value.trim();
  if (!content) return;
  if (muted) { $("status").textContent = "你已被禁言"; return; }
  socket.emit("chat:send", { nickname: myName, content });
  $("messageInput").value = "";
}
$("sendBtn").onclick = send;
$("messageInput").addEventListener("keydown", e => {
  if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); }
});
$("emojiBtn").onclick = () => $("emojiPanel").classList.toggle("hidden");
$("emojiPanel").onclick = e => {
  const emoji = e.target.textContent.trim(); if (emoji) $("messageInput").value += emoji;
  $("messageInput").focus();
};
$("imageInput").onchange = async e => {
  const file = e.target.files[0]; if (!file) return;
  if (muted) { $("status").textContent = "你已被禁言，不能发送图片"; e.target.value = ""; return; }
  $("status").textContent = "正在上传图片…";
  const form = new FormData(); form.append("image", file);
  try {
    const res = await fetch("/upload", { method: "POST", body: form });
    const result = await res.json(); if (!res.ok) throw new Error(result.error || "上传失败");
    socket.emit("chat:send", { nickname: myName, image: result.url });
    $("status").textContent = "图片已发送";
  } catch (err) { $("status").textContent = err.message; }
  e.target.value = "";
};
$("adminBtn").onclick = () => $("adminModal").classList.remove("hidden");
$("closeAdmin").onclick = () => $("adminModal").classList.add("hidden");
$("adminLogin").onclick = () => socket.emit("admin:login", $("adminPassword").value);
socket.on("admin:result", result => {
  adminLoggedIn = result.ok; $("adminStatus").textContent = result.message;
  $("pokeBtn").disabled = $("muteBtn").disabled = $("unmuteBtn").disabled = !result.ok;
});
$("pokeBtn").onclick = () => {
  if (!adminLoggedIn) return;
  socket.emit("admin:poke", { target: $("pokeTarget").value.trim() || "所有人" });
  $("adminStatus").textContent = "戳一戳已发送";
};
$("muteBtn").onclick = () => socket.emit("admin:mute", {
  nickname: $("muteName").value.trim(), minutes: Number($("muteMinutes").value) || 0
});
$("unmuteBtn").onclick = () => socket.emit("admin:unmute", { nickname: $("muteName").value.trim() });

// One-to-one WebRTC audio calls. Only the caller creates the offer.
let activeCallPeer = null;
let incomingCaller = null;
let localStream = null;
let pc = null;
let callRole = null;
let pendingIceCandidates = [];
const rtcConfig = {
  iceServers: [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" }
  ]
};
let onlineUsers = [];

function renderUsers(users) {
  onlineUsers = users || [];
  const select = $("callTarget");
  const previous = select.value;
  select.innerHTML = '<option value="">选择要呼叫的人</option>';
  onlineUsers.filter(u => u.id !== socket.id).forEach(u => {
    const opt = document.createElement("option");
    opt.value = u.id;
    opt.textContent = u.nickname + (u.id === activeCallPeer ? "（通话中）" : "");
    select.appendChild(opt);
  });
  if ([...select.options].some(o => o.value === previous)) select.value = previous;
}
socket.on("users:update", renderUsers);
socket.on("connect", () => socket.emit("user:hello", myName));

function setCallStatus(text) { $("voiceStatus").textContent = text; }
function setCallButtons(active) {
  $("callBtn").disabled = active;
  $("hangupBtn").disabled = !active;
  $("callTarget").disabled = active;
}
async function getMic() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    throw new Error("当前浏览器不支持麦克风，请使用 HTTPS 页面");
  }
  if (!localStream) localStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
  return localStream;
}
function closePeer() {
  pendingIceCandidates = [];
  if (pc) { pc.onicecandidate = null; pc.ontrack = null; pc.close(); pc = null; }
  if (localStream) { localStream.getTracks().forEach(t => t.stop()); localStream = null; }
  const remoteAudio = $("remoteAudio");
  if (remoteAudio) remoteAudio.srcObject = null;
}
async function createPeer(peerId) {
  await getMic();
  pc = new RTCPeerConnection(rtcConfig);
  localStream.getTracks().forEach(track => pc.addTrack(track, localStream));
  pc.onicecandidate = e => {
    if (e.candidate && activeCallPeer) socket.emit("call:ice", { to: activeCallPeer, data: e.candidate });
  };
  pc.ontrack = e => {
    let audio = $("remoteAudio");
    if (!audio) {
      audio = document.createElement("audio");
      audio.id = "remoteAudio"; audio.autoplay = true; audio.playsInline = true;
      document.body.appendChild(audio);
    }
    audio.srcObject = e.streams[0];
    audio.play().catch(() => setCallStatus("已连接，请点击页面允许播放声音"));
  };
  pc.onconnectionstatechange = () => {
    if (!pc) return;
    if (pc.connectionState === "connected") setCallStatus("🟢 语音已接通");
    if (pc.connectionState === "failed") setCallStatus("连接失败：可能需要 TURN 中继服务器");
    if (pc.connectionState === "disconnected") setCallStatus("网络连接中断");
  };
}
async function hangup(sendSignal = true) {
  if (sendSignal && activeCallPeer) socket.emit("call:cancel");
  closePeer();
  activeCallPeer = null; incomingCaller = null; callRole = null;
  $("incomingModal").classList.add("hidden");
  setCallButtons(false);
  setCallStatus("未通话");
}
$("callBtn").onclick = async () => {
  const target = $("callTarget").value;
  if (!target) { setCallStatus("请先选择一个在线成员"); return; }
  try {
    await getMic();
    activeCallPeer = target; callRole = "caller";
    socket.emit("call:invite", { to: target });
    setCallStatus("正在呼叫…等待对方接听");
    setCallButtons(true);
  } catch (err) { closePeer(); setCallStatus("麦克风无法开启：" + err.message); }
};
$("hangupBtn").onclick = () => hangup(true);

socket.on("call:incoming", data => {
  incomingCaller = data.from;
  $("incomingText").textContent = (data.nickname || "一位成员") + " 正在呼叫你";
  $("incomingModal").classList.remove("hidden");
});
$("acceptCall").onclick = async () => {
  if (!incomingCaller) return;
  try {
    await getMic();
    activeCallPeer = incomingCaller; callRole = "callee";
    $("incomingModal").classList.add("hidden");
    setCallButtons(true); setCallStatus("已接听，正在连接…");
    socket.emit("call:accept", { from: incomingCaller });
    // Callee waits for caller's offer; no simultaneous offer is created.
  } catch (err) {
    socket.emit("call:reject", { from: incomingCaller });
    await hangup(false);
    setCallStatus("麦克风无法开启：" + err.message);
  }
};
$("rejectCall").onclick = () => {
  if (incomingCaller) socket.emit("call:reject", { from: incomingCaller });
  incomingCaller = null; $("incomingModal").classList.add("hidden");
  setCallStatus("已拒绝来电");
};
socket.on("call:accepted", async data => {
  if (!activeCallPeer || callRole !== "caller") return;
  try {
    await createPeer(activeCallPeer);
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    socket.emit("call:offer", { to: activeCallPeer, data: pc.localDescription });
    setCallStatus("对方已接听，正在连接…");
  } catch (err) { setCallStatus("建立通话失败：" + err.message); await hangup(true); }
});
socket.on("call:offer", async payload => {
  if (!activeCallPeer || payload.from !== activeCallPeer || callRole !== "callee") return;
  try {
    await createPeer(activeCallPeer);
    await pc.setRemoteDescription(new RTCSessionDescription(payload.data));
    for (const candidate of pendingIceCandidates) {
      try { await pc.addIceCandidate(new RTCIceCandidate(candidate)); } catch (_) {}
    }
    pendingIceCandidates = [];
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    socket.emit("call:answer", { to: activeCallPeer, data: pc.localDescription });
  } catch (err) { setCallStatus("接听失败：" + err.message); await hangup(true); }
});
socket.on("call:answer", async payload => {
  if (pc && activeCallPeer === payload.from) {
    try {
      await pc.setRemoteDescription(new RTCSessionDescription(payload.data));
      for (const candidate of pendingIceCandidates) {
        try { await pc.addIceCandidate(new RTCIceCandidate(candidate)); } catch (_) {}
      }
      pendingIceCandidates = [];
    }
    catch (err) { setCallStatus("连接协商失败：" + err.message); }
  }
});
socket.on("call:ice", async payload => {
  if (activeCallPeer !== payload.from || !payload.data) return;
  if (!pc || !pc.remoteDescription) { pendingIceCandidates.push(payload.data); return; }
  try { await pc.addIceCandidate(new RTCIceCandidate(payload.data)); } catch (_) {}
});
socket.on("call:status", async data => {
  if (data.state === "calling") setCallStatus("正在呼叫 " + data.nickname + "…");
  if (data.state === "failed") { setCallStatus(data.message); await hangup(false); }
  if (data.state === "rejected") { setCallStatus(data.nickname + " 拒绝了通话"); await hangup(false); }
});
socket.on("call:ended", async data => {
  await hangup(false);
  setCallStatus(data.reason || "通话已结束");
});
window.addEventListener("beforeunload", () => { if (activeCallPeer) socket.emit("call:cancel"); });
