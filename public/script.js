// ==========================================================================
// StudyPilot — Frontend Chat Controller
// Communicates with existing FastAPI POST /chat endpoint
// ==========================================================================

(() => {
  "use strict";

  const STORAGE_KEY = "studypilot_sessions_v1";
  const MOBILE_BREAKPOINT = 900;

  // DOM Elements
  const appShell = document.getElementById("app-shell");
  const sidebarBackdrop = document.getElementById("sidebar-backdrop");
  const sidebarToggleBtn = document.getElementById("sidebar-toggle-btn");
  const sidebarCloseBtn = document.getElementById("sidebar-close-btn");

  const newChatBtn = document.getElementById("new-chat-btn");
  const topbarNewChatBtn = document.getElementById("topbar-new-chat-btn");
  const clearAllBtn = document.getElementById("clear-all-btn");
  const historyList = document.getElementById("history-list");
  const navItems = document.querySelectorAll(".nav-item");

  const chatTitleEl = document.getElementById("chat-title");
  const chatViewport = document.getElementById("chat-viewport");
  const welcomeScreen = document.getElementById("welcome-screen");
  const messagesContainer = document.getElementById("messages-container");
  const messagesList = document.getElementById("messages-list");
  const scrollBottomBtn = document.getElementById("scroll-bottom-btn");

  const messageInput = document.getElementById("message-input");
  const sendBtn = document.getElementById("send-btn");

  const guideModal = document.getElementById("guide-modal");
  const closeGuideBtn = document.getElementById("close-guide-btn");
  const promptsModal = document.getElementById("prompts-modal");
  const closePromptsBtn = document.getElementById("close-prompts-btn");

  // State
  let sessions = loadSessions();
  let currentSessionId = generateSessionId();
  let isSending = false;
  let thinkingStatusTimer = null;

  // --------------------------------------------------------------------------
  // Helpers
  // --------------------------------------------------------------------------

  function generateSessionId() {
    if (window.crypto && typeof window.crypto.randomUUID === "function") {
      return window.crypto.randomUUID();
    }
    return "sess-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
  }

  function loadSessions() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function saveSessions() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(sessions.slice(0, 25)));
    } catch {
      // Ignore storage quota errors gracefully
    }
  }

  function getCurrentSession() {
    return sessions.find((s) => s.id === currentSessionId) || null;
  }

  function formatTime(isoString) {
    try {
      const date = isoString ? new Date(isoString) : new Date();
      return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    } catch {
      return "";
    }
  }

  function escapeHtml(text) {
    return text
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  // Lightweight, XSS-safe Markdown formatter for AI replies
  function formatMarkdown(rawText) {
    const safe = escapeHtml(rawText || "").replace(/\r\n/g, "\n");
    const codeBlocks = [];

    // Extract fenced code blocks first
    let processed = safe.replace(/```([\w-]*)\n([\s\S]*?)```/g, (_, _lang, code) => {
      const idx = codeBlocks.length;
      codeBlocks.push(`<pre><code>${code.trimEnd()}</code></pre>`);
      return `__CODE_BLOCK_${idx}__`;
    });

    const lines = processed.split("\n");
    const htmlParts = [];
    let listType = null;

    const closeList = () => {
      if (listType) {
        htmlParts.push(`</${listType}>`);
        listType = null;
      }
    };

    const formatInline = (str) => {
      const inlineCodes = [];
      const withCodeTokens = str.replace(/`([^`]+)`/g, (_, code) => {
        const idx = inlineCodes.length;
        inlineCodes.push(`<code>${code}</code>`);
        return `__INLINE_CODE_${idx}__`;
      });

      const formatted = withCodeTokens
        .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
        .replace(/\*([^*\n]+)\*/g, "<em>$1</em>");

      return formatted.replace(/__INLINE_CODE_(\d+)__/g, (_, idx) => inlineCodes[Number(idx)]);
    };

    for (const line of lines) {
      const trimmed = line.trim();

      if (!trimmed) {
        closeList();
        continue;
      }

      const codeMatch = trimmed.match(/^__CODE_BLOCK_(\d+)__$/);
      if (codeMatch) {
        closeList();
        htmlParts.push(codeBlocks[Number(codeMatch[1])]);
        continue;
      }

      const headingMatch = trimmed.match(/^(#{1,3})\s+(.+)$/);
      if (headingMatch) {
        closeList();
        const level = headingMatch[1].length;
        htmlParts.push(`<h${level}>${formatInline(headingMatch[2])}</h${level}>`);
        continue;
      }

      const ulMatch = trimmed.match(/^[-*•]\s+(.+)$/);
      if (ulMatch) {
        if (listType !== "ul") {
          closeList();
          listType = "ul";
          htmlParts.push("<ul>");
        }
        htmlParts.push(`<li>${formatInline(ulMatch[1])}</li>`);
        continue;
      }

      const olMatch = trimmed.match(/^\d+\.\s+(.+)$/);
      if (olMatch) {
        if (listType !== "ol") {
          closeList();
          listType = "ol";
          htmlParts.push("<ol>");
        }
        htmlParts.push(`<li>${formatInline(olMatch[1])}</li>`);
        continue;
      }

      closeList();
      htmlParts.push(`<p>${formatInline(trimmed)}</p>`);
    }

    closeList();
    return htmlParts.join("") || `<p>${escapeHtml(rawText || "")}</p>`;
  }

  // --------------------------------------------------------------------------
  // Sidebar & Navigation Controls
  // --------------------------------------------------------------------------

  function isMobile() {
    return window.innerWidth <= MOBILE_BREAKPOINT;
  }

  function openMobileSidebar() {
    appShell.classList.add("sidebar-mobile-open");
  }

  function closeMobileSidebar() {
    appShell.classList.remove("sidebar-mobile-open");
  }

  function toggleSidebar() {
    if (isMobile()) {
      appShell.classList.toggle("sidebar-mobile-open");
    } else {
      appShell.classList.toggle("sidebar-collapsed");
    }
  }

  function setActiveNav(key) {
    navItems.forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.nav === key);
    });
  }

  function openModal(modal) {
    modal.hidden = false;
  }

  function closeModal(modal) {
    modal.hidden = true;
    setActiveNav("chat");
  }

  // --------------------------------------------------------------------------
  // Session & History Rendering
  // --------------------------------------------------------------------------

  function renderHistoryList() {
    historyList.innerHTML = "";

    if (sessions.length === 0) {
      const emptyLi = document.createElement("li");
      emptyLi.className = "history-empty";
      emptyLi.textContent = "Your conversations will appear here.";
      historyList.appendChild(emptyLi);
      return;
    }

    sessions.forEach((session) => {
      const li = document.createElement("li");
      li.className = "history-item" + (session.id === currentSessionId ? " active" : "");

      const selectBtn = document.createElement("button");
      selectBtn.type = "button";
      selectBtn.className = "history-item-btn";
      selectBtn.title = session.title;
      selectBtn.innerHTML = `
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
        </svg>
        <span class="history-item-title"></span>
      `;
      selectBtn.querySelector(".history-item-title").textContent = session.title;
      selectBtn.addEventListener("click", () => {
        if (isSending) return;
        loadSession(session.id);
        if (isMobile()) closeMobileSidebar();
      });

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "history-delete-btn";
      delBtn.setAttribute("aria-label", `Delete ${session.title}`);
      delBtn.innerHTML = `
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M18 6L6 18M6 6l12 12"/>
        </svg>
      `;
      delBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        if (isSending) return;
        deleteSession(session.id);
      });

      li.appendChild(selectBtn);
      li.appendChild(delBtn);
      historyList.appendChild(li);
    });
  }

  function startNewChat() {
    if (isSending) return;
    currentSessionId = generateSessionId();
    chatTitleEl.textContent = "New Study Session";
    messagesList.innerHTML = "";
    messagesContainer.hidden = true;
    welcomeScreen.hidden = false;
    scrollBottomBtn.hidden = true;
    setActiveNav("chat");
    renderHistoryList();
    if (isMobile()) closeMobileSidebar();
    messageInput.focus();
  }

  function loadSession(sessionId) {
    const session = sessions.find((s) => s.id === sessionId);
    if (!session) return;

    currentSessionId = session.id;
    chatTitleEl.textContent = session.title;
    messagesList.innerHTML = "";

    if (!session.messages || session.messages.length === 0) {
      welcomeScreen.hidden = false;
      messagesContainer.hidden = true;
    } else {
      welcomeScreen.hidden = true;
      messagesContainer.hidden = false;
      session.messages.forEach((msg) => {
        appendMessageElement(msg.role, msg.content, msg.timestamp, msg.isError);
      });
      scrollToBottom(false);
    }

    setActiveNav("chat");
    renderHistoryList();
  }

  function deleteSession(sessionId) {
    sessions = sessions.filter((s) => s.id !== sessionId);
    saveSessions();
    if (sessionId === currentSessionId) {
      startNewChat();
    } else {
      renderHistoryList();
    }
  }

  function recordMessageInSession(role, content, isError = false) {
    const timestamp = new Date().toISOString();
    let session = getCurrentSession();

    if (!session) {
      const titleText =
        role === "user"
          ? content.length > 42
            ? content.slice(0, 42) + "..."
            : content
          : "Study Session";
      session = {
        id: currentSessionId,
        title: titleText,
        updatedAt: timestamp,
        messages: [],
      };
      sessions.unshift(session);
      chatTitleEl.textContent = titleText;
    } else {
      session.updatedAt = timestamp;
      // Move active session to top
      sessions = [session, ...sessions.filter((s) => s.id !== session.id)];
    }

    session.messages.push({ role, content, timestamp, isError });
    saveSessions();
    renderHistoryList();
    return timestamp;
  }

  // --------------------------------------------------------------------------
  // Message DOM Rendering
  // --------------------------------------------------------------------------

  function createAvatarEl(role) {
    const avatar = document.createElement("div");
    avatar.className = "message-avatar";
    avatar.setAttribute("aria-hidden", "true");
    if (role === "assistant") {
      avatar.innerHTML = `
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
          <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z"/>
        </svg>
      `;
    } else {
      avatar.textContent = "You";
    }
    return avatar;
  }

  function appendMessageElement(role, content, timestamp, isError = false, retryText = "") {
    welcomeScreen.hidden = true;
    messagesContainer.hidden = false;

    const row = document.createElement("div");
    row.className = `message-row ${role}` + (isError ? " is-error" : "");

    const avatar = createAvatarEl(role);
    const body = document.createElement("div");
    body.className = "message-body";

    const bubble = document.createElement("div");
    bubble.className = "message-bubble";

    if (role === "user") {
      bubble.textContent = content;
    } else {
      bubble.innerHTML = formatMarkdown(content);
    }

    if (isError && retryText) {
      const retryBtn = document.createElement("button");
      retryBtn.type = "button";
      retryBtn.className = "retry-btn";
      retryBtn.textContent = "Retry question";
      retryBtn.addEventListener("click", () => {
        if (isSending) return;
        const session = getCurrentSession();
        if (session && session.messages.length > 0 && session.messages[session.messages.length - 1].isError) {
          session.messages.pop();
          saveSessions();
        }
        row.remove();
        sendMessage(retryText, { skipUserBubble: true });
      });
      bubble.appendChild(retryBtn);
    }

    const meta = document.createElement("div");
    meta.className = "message-meta";

    const timeSpan = document.createElement("span");
    timeSpan.textContent = formatTime(timestamp);
    meta.appendChild(timeSpan);

    if (role === "assistant" && !isError) {
      const copyBtn = document.createElement("button");
      copyBtn.type = "button";
      copyBtn.className = "copy-btn";
      copyBtn.innerHTML = `
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <rect x="9" y="9" width="13" height="13" rx="2" ry="2"/>
          <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>
        </svg>
        <span>Copy</span>
      `;
      copyBtn.addEventListener("click", async () => {
        try {
          await navigator.clipboard.writeText(content);
          copyBtn.classList.add("copied");
          copyBtn.querySelector("span").textContent = "Copied";
          setTimeout(() => {
            copyBtn.classList.remove("copied");
            copyBtn.querySelector("span").textContent = "Copy";
          }, 1800);
        } catch {
          // Clipboard unavailable
        }
      });
      meta.appendChild(copyBtn);
    }

    body.appendChild(bubble);
    body.appendChild(meta);
    row.appendChild(avatar);
    row.appendChild(body);
    messagesList.appendChild(row);

    scrollToBottom(true);
    return row;
  }

  function appendThinkingElement() {
    welcomeScreen.hidden = true;
    messagesContainer.hidden = false;

    const row = document.createElement("div");
    row.className = "message-row assistant";

    const avatar = createAvatarEl("assistant");
    const body = document.createElement("div");
    body.className = "message-body";

    const bubble = document.createElement("div");
    bubble.className = "message-bubble thinking-bubble";
    bubble.innerHTML = `
      <div class="thinking-top">
        <div class="thinking-dots" aria-hidden="true">
          <span></span><span></span><span></span>
        </div>
        <span class="thinking-label">Searching study material...</span>
      </div>
      <div class="thinking-shimmer" aria-hidden="true"></div>
    `;

    body.appendChild(bubble);
    row.appendChild(avatar);
    row.appendChild(body);
    messagesList.appendChild(row);

    const labelEl = bubble.querySelector(".thinking-label");
    thinkingStatusTimer = setTimeout(() => {
      if (labelEl) labelEl.textContent = "Synthesizing answer...";
    }, 1600);

    scrollToBottom(true);
    return row;
  }

  function scrollToBottom(smooth = true) {
    chatViewport.scrollTo({
      top: chatViewport.scrollHeight,
      behavior: smooth ? "smooth" : "auto",
    });
  }

  // --------------------------------------------------------------------------
  // Input Sizing & Backend API Request
  // --------------------------------------------------------------------------

  function autoResizeInput() {
    messageInput.style.height = "auto";
    messageInput.style.height = Math.min(messageInput.scrollHeight, 160) + "px";
    updateSendButtonState();
  }

  function updateSendButtonState() {
    const hasText = messageInput.value.trim().length > 0;
    sendBtn.disabled = isSending || !hasText;
  }

  async function sendMessage(overrideText = null, options = {}) {
    const message = (overrideText !== null ? overrideText : messageInput.value).trim();
    if (!message || isSending) return;

    isSending = true;
    sendBtn.classList.add("loading");
    updateSendButtonState();

    if (overrideText === null) {
      messageInput.value = "";
      autoResizeInput();
    }

    if (!options.skipUserBubble) {
      const userTime = recordMessageInSession("user", message);
      appendMessageElement("user", message, userTime);
    }

    const thinkingRow = appendThinkingElement();

    try {
      const response = await fetch("/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: message,
          session_id: currentSessionId,
        }),
      });

      if (!response.ok) {
        throw new Error("Server error " + response.status);
      }

      const data = await response.json();
      const answerText =
        typeof data.answer === "string" && data.answer.trim().length > 0
          ? data.answer
          : "I received an empty response from the server.";

      clearTimeout(thinkingStatusTimer);
      thinkingRow.remove();

      const botTime = recordMessageInSession("assistant", answerText);
      appendMessageElement("assistant", answerText, botTime);
    } catch (error) {
      clearTimeout(thinkingStatusTimer);
      thinkingRow.remove();

      const errorText = "Error: " + (error && error.message ? error.message : "Unable to reach the backend.");
      const errTime = recordMessageInSession("assistant", errorText, true);
      appendMessageElement("assistant", errorText, errTime, true, message);
    } finally {
      isSending = false;
      sendBtn.classList.remove("loading");
      updateSendButtonState();
      if (!isMobile()) messageInput.focus();
    }
  }

  // --------------------------------------------------------------------------
  // Event Listeners
  // --------------------------------------------------------------------------

  sidebarToggleBtn.addEventListener("click", toggleSidebar);
  sidebarCloseBtn.addEventListener("click", closeMobileSidebar);
  sidebarBackdrop.addEventListener("click", closeMobileSidebar);

  newChatBtn.addEventListener("click", startNewChat);
  topbarNewChatBtn.addEventListener("click", startNewChat);

  clearAllBtn.addEventListener("click", () => {
    if (isSending || sessions.length === 0) return;
    sessions = [];
    saveSessions();
    startNewChat();
  });

  navItems.forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = btn.dataset.nav;
      setActiveNav(target);
      if (target === "guide") {
        openModal(guideModal);
      } else if (target === "prompts") {
        openModal(promptsModal);
      }
      if (isMobile()) closeMobileSidebar();
    });
  });

  // Suggested cards on Welcome Screen & Prompts Modal
  document.querySelectorAll(".suggestion-card, .modal-prompt-item").forEach((card) => {
    card.addEventListener("click", () => {
      const prompt = card.getAttribute("data-prompt");
      if (!promptsModal.hidden) closeModal(promptsModal);
      if (prompt) sendMessage(prompt);
    });
  });

  // Modal close actions
  closeGuideBtn.addEventListener("click", () => closeModal(guideModal));
  closePromptsBtn.addEventListener("click", () => closeModal(promptsModal));
  [guideModal, promptsModal].forEach((modal) => {
    modal.addEventListener("click", (e) => {
      if (e.target === modal) closeModal(modal);
    });
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (!guideModal.hidden) closeModal(guideModal);
      if (!promptsModal.hidden) closeModal(promptsModal);
      if (isMobile()) closeMobileSidebar();
    }
  });

  // Input interactions
  messageInput.addEventListener("input", autoResizeInput);
  messageInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  });
  sendBtn.addEventListener("click", () => sendMessage());

  // Scroll-to-bottom visibility
  chatViewport.addEventListener("scroll", () => {
    if (messagesContainer.hidden) {
      scrollBottomBtn.hidden = true;
      return;
    }
    const distanceFromBottom =
      chatViewport.scrollHeight - chatViewport.scrollTop - chatViewport.clientHeight;
    scrollBottomBtn.hidden = distanceFromBottom < 120;
  });

  scrollBottomBtn.addEventListener("click", () => scrollToBottom(true));

  // Initialize UI
  renderHistoryList();
  updateSendButtonState();
  if (!isMobile()) messageInput.focus();
})();
