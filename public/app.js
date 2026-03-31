// ============================================================
// BlockTodo — WebSocket Client Application
// Each browser tab = a real independent node in the network
// ============================================================

(function () {
  'use strict';

  // ── DOM References ──────────────────────────────────────────
  const $ = (sel) => document.querySelector(sel);

  const connectOverlay = $('#connect-overlay');
  const connectHint = $('#connect-hint');
  const todoInput = $('#todo-input');
  const prioritySelect = $('#priority-select');
  const btnAddTodo = $('#btn-add-todo');
  const btnMine = $('#btn-mine');
  const pendingList = $('#pending-list');
  const pendingCount = $('#pending-count');
  const todoList = $('#todo-list');
  const todoCount = $('#todo-count');
  const nodesGrid = $('#nodes-grid');
  const miningDisplay = $('#mining-display');
  const chainDisplay = $('#chain-display');
  const activityLog = $('#activity-log');
  const blockCountEl = $('#block-count');
  const txnCountEl = $('#txn-count');
  const nodesOnlineEl = $('#nodes-online');
  const chainStatusEl = $('#chain-status');
  const miningOverlay = $('#mining-overlay');
  const miningOverlayText = $('#mining-overlay-text');
  const myNodeEmoji = $('#my-node-emoji');
  const myNodeName = $('#my-node-name');
  const validateCard = $('#validate-card');
  const validateInfo = $('#validate-info');
  const btnAccept = $('#btn-accept');
  const btnReject = $('#btn-reject');

  // ── State ───────────────────────────────────────────────────
  let myNodeId = null;
  let myIdentity = null;
  let chain = [];
  let pendingTransactions = [];
  let nodes = [];
  let difficulty = 3;
  let currentFilter = 'all';
  let isMining = false;
  let pendingValidationBlock = null;
  let ws = null;

  // ── WebSocket Connection ───────────────────────────────────
  function connect() {
    const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
    ws = new WebSocket(`${protocol}//${location.host}`);

    ws.onopen = () => {
      connectHint.textContent = 'Connected! Loading blockchain state…';
    };

    ws.onclose = () => {
      connectOverlay.classList.remove('hidden');
      connectHint.textContent = 'Disconnected. Reconnecting in 3s…';
      myNodeName.textContent = 'Disconnected';
      setTimeout(connect, 3000);
    };

    ws.onerror = () => {
      connectHint.textContent = 'Connection failed. Retrying…';
    };

    ws.onmessage = (event) => {
      const msg = JSON.parse(event.data);
      handleMessage(msg);
    };
  }

  // ── Message Handler ────────────────────────────────────────
  function handleMessage(msg) {
    switch (msg.type) {

      case 'welcome':
        myNodeId = msg.nodeId;
        myIdentity = msg.identity;
        chain = msg.chain;
        pendingTransactions = msg.pendingTransactions;
        difficulty = msg.difficulty;
        nodes = msg.nodes;

        myNodeEmoji.textContent = myIdentity.emoji;
        myNodeName.textContent = myIdentity.name;

        connectOverlay.classList.add('hidden');

        renderChain(chain);
        renderPending(pendingTransactions);
        renderNodes(nodes);
        renderTodos();
        updateStats();
        addLog(`🚀 Connected as ${myIdentity.emoji} ${myIdentity.name}`, 'success');
        break;

      case 'nodes-updated':
        nodes = msg.nodes;
        renderNodes(nodes);
        nodesOnlineEl.textContent = nodes.length;
        break;

      case 'pending-updated':
        pendingTransactions = msg.pendingTransactions;
        renderPending(pendingTransactions);
        break;

      case 'chain-updated':
        chain = msg.chain;
        renderChain(chain);
        renderTodos();
        updateStats();
        break;

      case 'mining-started':
        if (msg.minerId !== myNodeId) {
          showMiningWatching(msg.miner, msg.blockIndex);
        }
        break;

      case 'mining-progress':
        updateMiningProgress(msg.nonce, msg.hash);
        break;

      case 'mine-approved':
        startLocalMining(msg.blockTemplate, msg.difficulty);
        break;

      case 'mine-rejected':
        isMining = false;
        miningOverlay.classList.add('hidden');
        addLog(`❌ Mine request rejected: ${msg.reason}`, 'warning');
        btnMine.disabled = false;
        break;

      case 'block-broadcast':
        showMiningComplete(msg.block, msg.attempts, msg.miner);
        break;

      case 'validate-request':
        showValidationRequest(msg.block);
        break;

      case 'consensus-vote':
        // Another node voted
        break;

      case 'consensus-complete':
        hideValidationRequest();
        miningOverlay.classList.add('hidden');
        isMining = false;
        btnMine.disabled = pendingTransactions.length === 0;
        showMiningIdle();
        if (msg.accepted) {
          chainStatusEl.textContent = '✓ Valid';
          chainStatusEl.className = 'stat-value chain-valid';
        }
        break;

      case 'block-invalid':
        isMining = false;
        miningOverlay.classList.add('hidden');
        addLog(`❌ ${msg.reason}`, 'warning');
        showMiningIdle();
        break;

      case 'log':
        addLog(msg.msg, msg.logType || 'info');
        break;
    }
  }

  // ── Helpers ─────────────────────────────────────────────────
  function timeStr() {
    return new Date().toLocaleTimeString('en-US', {
      hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit'
    });
  }

  function addLog(msg, type = 'info') {
    const entry = document.createElement('div');
    entry.className = `log-entry log-${type}`;
    entry.innerHTML = `<span class="log-time">${timeStr()}</span><span class="log-msg">${msg}</span>`;
    activityLog.prepend(entry);
    while (activityLog.children.length > 80) {
      activityLog.removeChild(activityLog.lastChild);
    }
  }

  function shortHash(hash) {
    if (!hash) return '—';
    return hash.substring(0, 8) + '…' + hash.substring(hash.length - 6);
  }

  function formatHashWithZeros(hash, diff) {
    if (!hash) return '';
    return `<span class="hash-zeros">${hash.substring(0, diff)}</span>${hash.substring(diff)}`;
  }

  function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }

  function updateStats() {
    blockCountEl.textContent = chain.length;
    const txnTotal = chain.reduce((sum, b) =>
      sum + b.transactions.filter(t => t.type !== 'GENESIS').length, 0);
    txnCountEl.textContent = txnTotal;
    nodesOnlineEl.textContent = nodes.length;
  }

  function getTodos() {
    const todosMap = new Map();
    for (const block of chain) {
      for (const tx of block.transactions) {
        switch (tx.type) {
          case 'ADD_TODO':
            todosMap.set(tx.todoId, {
              id: tx.todoId,
              text: tx.text,
              completed: false,
              priority: tx.priority || 'medium',
              blockIndex: block.index,
              createdAt: tx.timestamp,
            });
            break;
          case 'COMPLETE_TODO':
            if (todosMap.has(tx.todoId)) {
              todosMap.get(tx.todoId).completed = true;
            }
            break;
          case 'DELETE_TODO':
            todosMap.delete(tx.todoId);
            break;
        }
      }
    }
    return Array.from(todosMap.values());
  }

  // ── Render Nodes ────────────────────────────────────────────
  function renderNodes(nodesList) {
    nodesGrid.innerHTML = '';
    nodesList.forEach((node) => {
      const isMe = node.id === myNodeId;
      const card = document.createElement('div');
      card.className = `node-card ${node.status} ${isMe ? 'is-you' : ''}`;
      card.style.setProperty('--node-color', node.color);
      card.innerHTML = `
        <div class="node-header">
          <span class="node-emoji">${node.emoji}</span>
          <span class="node-name">${node.name}</span>
          ${isMe ? '<span class="node-you-tag">You</span>' : ''}
          <span class="node-status ${node.status}">${node.status}</span>
        </div>
        <div class="node-message">${node.lastMessage}</div>
        <div class="node-validated">Blocks validated: ${node.blocksValidated}</div>
      `;
      nodesGrid.appendChild(card);
    });
  }

  // ── Render Pending ──────────────────────────────────────────
  function renderPending(txns) {
    pendingCount.textContent = txns.length;
    btnMine.disabled = txns.length === 0 || isMining;

    if (txns.length === 0) {
      pendingList.innerHTML = '<div class="empty-state">No pending transactions</div>';
      return;
    }

    pendingList.innerHTML = '';
    txns.forEach((tx) => {
      const item = document.createElement('div');
      item.className = 'pending-item';
      const typeClass = tx.type === 'ADD_TODO' ? 'add' : tx.type === 'COMPLETE_TODO' ? 'complete' : 'delete';
      const label = tx.type === 'ADD_TODO' ? 'ADD' : tx.type === 'COMPLETE_TODO' ? 'DONE' : 'DEL';
      const desc = tx.type === 'ADD_TODO' ? escapeHtml(tx.text)
        : tx.todoId ? tx.todoId.substring(0, 8) + '…' : '';
      const submitter = tx.submittedBy ? `<span class="pending-submitter">by ${tx.submittedBy}</span>` : '';
      item.innerHTML = `
        <span class="pending-type ${typeClass}">${label}</span>
        <span class="pending-text">${desc}</span>
        ${submitter}
      `;
      pendingList.appendChild(item);
    });
  }

  // ── Render Todos ────────────────────────────────────────────
  function renderTodos() {
    const todos = getTodos();
    const filtered = todos.filter((t) => {
      if (currentFilter === 'active') return !t.completed;
      if (currentFilter === 'completed') return t.completed;
      return true;
    });

    todoCount.textContent = todos.length;

    if (filtered.length === 0) {
      const msg = todos.length === 0
        ? 'Add a task and mine it to the blockchain'
        : `No ${currentFilter} tasks`;
      todoList.innerHTML = `<div class="empty-state">${msg}</div>`;
      return;
    }

    todoList.innerHTML = '';
    filtered.forEach((todo) => {
      const item = document.createElement('div');
      item.className = `todo-item ${todo.completed ? 'completed' : ''}`;
      item.innerHTML = `
        <button class="todo-checkbox" data-id="${todo.id}" title="${todo.completed ? 'Completed' : 'Mark complete'}">${todo.completed ? '✓' : ''}</button>
        <span class="todo-text">${escapeHtml(todo.text)}</span>
        <span class="todo-priority ${todo.priority}">${todo.priority}</span>
        <span class="todo-block-ref">Block #${todo.blockIndex}</span>
        ${!todo.completed ? `<button class="todo-delete" data-id="${todo.id}" title="Delete task">✕</button>` : ''}
      `;
      todoList.appendChild(item);
    });
  }

  // ── Render Chain ────────────────────────────────────────────
  function renderChain(chainData) {
    chainDisplay.innerHTML = '';
    const reversed = [...chainData].reverse();
    reversed.forEach((block, i) => {
      if (i > 0) {
        const connector = document.createElement('div');
        connector.className = 'chain-connector';
        chainDisplay.appendChild(connector);
      }

      const isGenesis = block.index === 0;
      const card = document.createElement('div');
      card.className = `block-card ${isGenesis ? 'genesis' : ''}`;
      card.innerHTML = `
        <div class="block-header">
          <span class="block-index ${isGenesis ? 'genesis-idx' : ''}">#${block.index}</span>
          <span class="block-hash-short">${shortHash(block.hash)}</span>
          <span class="block-miner">${block.miner}</span>
          <span class="block-txn-count">${block.transactions.length} txn${block.transactions.length !== 1 ? 's' : ''}</span>
        </div>
        <div class="block-details">
          <div class="block-detail-grid">
            <span class="block-detail-label">Hash</span>
            <span class="block-detail-value">${block.hash}</span>
            <span class="block-detail-label">Prev Hash</span>
            <span class="block-detail-value">${block.previousHash}</span>
            <span class="block-detail-label">Nonce</span>
            <span class="block-detail-value">${block.nonce}</span>
            <span class="block-detail-label">Timestamp</span>
            <span class="block-detail-value">${new Date(block.timestamp).toLocaleString()}</span>
            <span class="block-detail-label">Miner</span>
            <span class="block-detail-value">${block.miner}</span>
          </div>
          <div class="block-txns">
            ${block.transactions.map((tx) => {
              const tc = tx.type === 'ADD_TODO' ? 'add' : tx.type === 'COMPLETE_TODO' ? 'complete' : tx.type === 'DELETE_TODO' ? 'delete' : 'genesis';
              const lb = tx.type === 'ADD_TODO' ? 'ADD' : tx.type === 'COMPLETE_TODO' ? 'DONE' : tx.type === 'DELETE_TODO' ? 'DEL' : 'GEN';
              const ds = tx.type === 'ADD_TODO' ? escapeHtml(tx.text) : tx.type === 'GENESIS' ? tx.data : tx.todoId ? tx.todoId.substring(0, 12) + '…' : '';
              return `<div class="block-txn"><span class="block-txn-type ${tc}">${lb}</span><span>${ds}</span></div>`;
            }).join('')}
          </div>
        </div>
      `;
      card.addEventListener('click', () => {
        card.querySelector('.block-details').classList.toggle('expanded');
      });
      chainDisplay.appendChild(card);
    });
  }

  // ── Mining Display ──────────────────────────────────────────
  function showMiningIdle() {
    miningDisplay.innerHTML = `
      <div class="mining-idle">
        <div class="mining-idle-icon">💎</div>
        <p>Awaiting mining request…</p>
      </div>
    `;
  }

  function showMiningActive(miner) {
    miningDisplay.innerHTML = `
      <div class="mining-active">
        <div class="mining-info">
          <span class="mining-label">Status</span>
          <span class="mining-value" id="mining-status-val">⛏️ Mining…</span>
          <span class="mining-label">Miner</span>
          <span class="mining-value">${miner}</span>
          <span class="mining-label">Difficulty</span>
          <span class="mining-value">${difficulty} (${'0'.repeat(difficulty)}…)</span>
          <span class="mining-label">Nonce</span>
          <span class="mining-value" id="mining-nonce-val">0</span>
        </div>
        <div class="hash-display" id="mining-hash-val">Calculating…</div>
      </div>
    `;
  }

  function showMiningWatching(miner, blockIndex) {
    showMiningActive(miner);
    const statusEl = $('#mining-status-val');
    if (statusEl) statusEl.textContent = `👀 ${miner} is mining block #${blockIndex}…`;
  }

  function updateMiningProgress(nonce, hash) {
    const nonceEl = $('#mining-nonce-val');
    const hashEl = $('#mining-hash-val');
    if (nonceEl) nonceEl.textContent = nonce.toLocaleString();
    if (hashEl) hashEl.innerHTML = formatHashWithZeros(hash, difficulty);
  }

  function showMiningComplete(block, attempts, miner) {
    const statusEl = $('#mining-status-val');
    const hashEl = $('#mining-hash-val');
    if (statusEl) {
      statusEl.textContent = `✅ Block #${block.index} mined by ${miner}!`;
      statusEl.classList.add('highlight');
    }
    if (hashEl) {
      hashEl.innerHTML = formatHashWithZeros(block.hash, difficulty);
      hashEl.classList.add('found');
    }
  }

  // ── Local Mining (PoW in browser) ──────────────────────────
  async function startLocalMining(template, diff) {
    isMining = true;
    miningOverlay.classList.remove('hidden');
    miningOverlayText.textContent = 'Mining in progress…';
    showMiningActive(myIdentity.name);
    addLog(`⛏️ Starting Proof-of-Work for block #${template.index}…`, 'mining');

    const block = new Block(
      template.index,
      template.timestamp,
      template.transactions,
      template.previousHash
    );

    const result = await block.mineBlock(diff, myIdentity.name, (nonce, hash) => {
      updateMiningProgress(nonce, hash);
      // Send progress to server for relay to other nodes
      if (nonce % 200 === 0) {
        wsSend({
          type: 'mining-progress',
          nonce,
          hash,
        });
      }
    });

    miningOverlayText.textContent = 'Block mined! Running consensus…';
    addLog(`💎 Found valid hash in ${result.attempts} attempts`, 'success');

    // Send mined block to server
    wsSend({
      type: 'block-mined',
      block: {
        index: block.index,
        timestamp: block.timestamp,
        transactions: block.transactions,
        previousHash: block.previousHash,
        nonce: block.nonce,
        hash: block.hash,
        miner: block.miner,
      },
      attempts: result.attempts,
    });
  }

  // ── Validation Request ─────────────────────────────────────
  function showValidationRequest(block) {
    pendingValidationBlock = block;
    validateCard.classList.remove('hidden');

    validateInfo.innerHTML = `
      <div class="validate-detail">
        <span class="validate-label">Block Index</span>
        <span class="validate-value">#${block.index}</span>
      </div>
      <div class="validate-detail">
        <span class="validate-label">Hash</span>
        <span class="validate-value">${shortHash(block.hash)}</span>
      </div>
      <div class="validate-detail">
        <span class="validate-label">Prev Hash</span>
        <span class="validate-value">${shortHash(block.previousHash)}</span>
      </div>
      <div class="validate-detail">
        <span class="validate-label">Nonce</span>
        <span class="validate-value">${block.nonce}</span>
      </div>
      <div class="validate-detail">
        <span class="validate-label">Miner</span>
        <span class="validate-value">${block.miner}</span>
      </div>
      <div class="validate-detail">
        <span class="validate-label">Transactions</span>
        <span class="validate-value">${block.transactions.length}</span>
      </div>
      <div class="validate-detail">
        <span class="validate-label">Hash Valid</span>
        <span class="validate-value">${block.hash.substring(0, difficulty) === '0'.repeat(difficulty) ? '✅ Yes' : '❌ No'}</span>
      </div>
      <div class="validate-detail">
        <span class="validate-label">Links to Chain</span>
        <span class="validate-value">${block.previousHash === chain[chain.length - 1]?.hash ? '✅ Yes' : '❌ No'}</span>
      </div>
    `;

    addLog(`🔍 Received block #${block.index} for validation — review and vote!`, 'consensus');
  }

  function hideValidationRequest() {
    validateCard.classList.add('hidden');
    pendingValidationBlock = null;
  }

  // ── Send WebSocket message ─────────────────────────────────
  function wsSend(msg) {
    if (ws && ws.readyState === 1) {
      ws.send(JSON.stringify(msg));
    }
  }

  // ── UI Event Listeners ─────────────────────────────────────

  // Add todo
  function addTodo() {
    const text = todoInput.value.trim();
    if (!text) return;
    wsSend({
      type: 'add-transaction',
      transaction: {
        type: 'ADD_TODO',
        todoId: crypto.randomUUID(),
        text,
        priority: prioritySelect.value,
      },
    });
    todoInput.value = '';
    todoInput.focus();
  }

  btnAddTodo.addEventListener('click', addTodo);
  todoInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') addTodo();
  });

  // Mine
  btnMine.addEventListener('click', () => {
    if (isMining) return;
    btnMine.disabled = true;
    wsSend({ type: 'request-mine' });
  });

  // Validation vote
  btnAccept.addEventListener('click', () => {
    if (!pendingValidationBlock) return;
    wsSend({ type: 'validate-response', accepted: true });
    addLog('✅ You accepted the block', 'success');
    hideValidationRequest();
  });

  btnReject.addEventListener('click', () => {
    if (!pendingValidationBlock) return;
    wsSend({ type: 'validate-response', accepted: false });
    addLog('❌ You rejected the block', 'warning');
    hideValidationRequest();
  });

  // Todo actions
  todoList.addEventListener('click', (e) => {
    const checkbox = e.target.closest('.todo-checkbox');
    const deleteBtn = e.target.closest('.todo-delete');

    if (checkbox) {
      const id = checkbox.dataset.id;
      const todos = getTodos();
      const todo = todos.find((t) => t.id === id);
      if (todo && !todo.completed) {
        wsSend({
          type: 'add-transaction',
          transaction: { type: 'COMPLETE_TODO', todoId: id },
        });
      }
    }

    if (deleteBtn) {
      const id = deleteBtn.dataset.id;
      wsSend({
        type: 'add-transaction',
        transaction: { type: 'DELETE_TODO', todoId: id },
      });
    }
  });

  // Filters
  document.querySelectorAll('.filter-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.filter-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      currentFilter = btn.dataset.filter;
      renderTodos();
    });
  });

  // ── Initialize ─────────────────────────────────────────────
  connect();

})();
