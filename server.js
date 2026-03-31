// ============================================================
// BlockTodo — WebSocket Server with Blockchain Consensus
// ============================================================
// Each browser tab connects as a real node. Mining happens in the
// browser, blocks are broadcast to all peers for validation, and
// consensus is reached when a majority of nodes accept the block.
// ============================================================

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');

const PORT = 8080;

// ── MIME types ────────────────────────────────────────────────
const MIME = {
  '.html': 'text/html',
  '.css': 'text/css',
  '.js': 'application/javascript',
  '.json': 'application/json',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

// ── Static file server ───────────────────────────────────────
const server = http.createServer((req, res) => {
  let filePath = req.url === '/' ? '/index.html' : req.url;
  filePath = path.join(__dirname, 'public', filePath);

  const ext = path.extname(filePath);
  const contentType = MIME[ext] || 'application/octet-stream';

  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404);
      res.end('Not Found');
      return;
    }
    res.writeHead(200, { 'Content-Type': contentType });
    res.end(data);
  });
});

// ── Node identities ─────────────────────────────────────────
const NODE_IDENTITIES = [
  { name: 'Node Alpha', color: '#00d4ff', emoji: '🔷' },
  { name: 'Node Beta',  color: '#ff6bdf', emoji: '🔶' },
  { name: 'Node Gamma', color: '#00ff88', emoji: '🟢' },
  { name: 'Node Delta', color: '#ffcc00', emoji: '🟡' },
  { name: 'Node Epsilon', color: '#ff4d6a', emoji: '🔴' },
  { name: 'Node Zeta',  color: '#7b61ff', emoji: '🟣' },
  { name: 'Node Eta',   color: '#ff8a3d', emoji: '🟠' },
  { name: 'Node Theta', color: '#00ffcc', emoji: '💎' },
];

// ── Server-side SHA-256 ──────────────────────────────────────
function sha256(data) {
  return crypto.createHash('sha256').update(data).digest('hex');
}

// ── Blockchain State (authoritative) ─────────────────────────
const blockchain = {
  chain: [],
  pendingTransactions: [],
  difficulty: 3,
};

// Create genesis block
function createGenesisBlock() {
  const block = {
    index: 0,
    timestamp: Date.now(),
    transactions: [{ type: 'GENESIS', data: 'Genesis Block' }],
    previousHash: '0',
    nonce: 0,
    miner: 'System',
  };
  const data = block.index + block.previousHash + block.timestamp +
    JSON.stringify(block.transactions) + block.nonce;
  block.hash = sha256(data);
  blockchain.chain.push(block);
}
createGenesisBlock();

function getLatestBlock() {
  return blockchain.chain[blockchain.chain.length - 1];
}

function getTodos() {
  const todosMap = new Map();
  for (const block of blockchain.chain) {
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
            todosMap.get(tx.todoId).completedBlockIndex = block.index;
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

// ── WebSocket Server ─────────────────────────────────────────
const wss = new WebSocketServer({ server });

// Connected nodes: Map<ws, nodeInfo>
const connectedNodes = new Map();
let nextNodeIdx = 0;

// Consensus state for current mining round
let consensusState = null;
// { block, minerNodeId, votes: Map<nodeId, 'accepted'|'rejected'>, requiredVotes, resolved }

function broadcast(msg, excludeWs = null) {
  const payload = JSON.stringify(msg);
  for (const [ws] of connectedNodes) {
    if (ws !== excludeWs && ws.readyState === 1) {
      ws.send(payload);
    }
  }
}

function broadcastAll(msg) {
  broadcast(msg, null);
}

function getNodesInfo() {
  const nodes = [];
  for (const [, info] of connectedNodes) {
    nodes.push({
      id: info.id,
      name: info.identity.name,
      color: info.identity.color,
      emoji: info.identity.emoji,
      status: info.status,
      lastMessage: info.lastMessage,
      blocksValidated: info.blocksValidated,
    });
  }
  return nodes;
}

function sendToNode(nodeId, msg) {
  for (const [ws, info] of connectedNodes) {
    if (info.id === nodeId && ws.readyState === 1) {
      ws.send(JSON.stringify(msg));
      return;
    }
  }
}

wss.on('connection', (ws) => {
  // Assign identity
  const identity = NODE_IDENTITIES[nextNodeIdx % NODE_IDENTITIES.length];
  nextNodeIdx++;
  const nodeId = crypto.randomUUID();

  const nodeInfo = {
    id: nodeId,
    identity,
    status: 'idle',
    lastMessage: '🟢 Connected',
    blocksValidated: 0,
  };
  connectedNodes.set(ws, nodeInfo);

  console.log(`✅ ${identity.name} connected (${connectedNodes.size} total nodes)`);

  // Send welcome with full state
  ws.send(JSON.stringify({
    type: 'welcome',
    nodeId,
    identity,
    chain: blockchain.chain,
    pendingTransactions: blockchain.pendingTransactions,
    difficulty: blockchain.difficulty,
    nodes: getNodesInfo(),
  }));

  // Tell everyone about the new node
  broadcastAll({ type: 'nodes-updated', nodes: getNodesInfo() });
  broadcastAll({
    type: 'log',
    msg: `🟢 ${identity.name} joined the network`,
    logType: 'success',
  });

  // ── Handle messages from this node ─────────────────────────
  ws.on('message', (raw) => {
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }

    switch (msg.type) {

      // ── Add Transaction ──────────────────────────────────
      case 'add-transaction': {
        const tx = {
          ...msg.transaction,
          timestamp: Date.now(),
          id: crypto.randomUUID(),
          submittedBy: nodeInfo.identity.name,
        };
        blockchain.pendingTransactions.push(tx);
        broadcastAll({
          type: 'pending-updated',
          pendingTransactions: blockchain.pendingTransactions,
        });
        broadcastAll({
          type: 'log',
          msg: `📝 ${nodeInfo.identity.name} submitted: ${tx.type} ${tx.type === 'ADD_TODO' ? '"' + tx.text + '"' : ''}`,
          logType: 'info',
        });
        break;
      }

      // ── Request to mine ──────────────────────────────────
      case 'request-mine': {
        if (consensusState) {
          ws.send(JSON.stringify({
            type: 'mine-rejected',
            reason: 'Mining/consensus already in progress',
          }));
          return;
        }
        if (blockchain.pendingTransactions.length === 0) {
          ws.send(JSON.stringify({
            type: 'mine-rejected',
            reason: 'No pending transactions',
          }));
          return;
        }

        const txns = [...blockchain.pendingTransactions];
        blockchain.pendingTransactions = [];

        const blockTemplate = {
          index: blockchain.chain.length,
          timestamp: Date.now(),
          transactions: txns,
          previousHash: getLatestBlock().hash,
        };

        // Update node statuses
        for (const [, n] of connectedNodes) {
          if (n.id === nodeId) {
            n.status = 'mining';
            n.lastMessage = '⛏️ Mining block…';
          } else {
            n.status = 'idle';
            n.lastMessage = '⏳ Waiting for miner…';
          }
        }

        broadcastAll({ type: 'nodes-updated', nodes: getNodesInfo() });
        broadcastAll({ type: 'pending-updated', pendingTransactions: blockchain.pendingTransactions });
        broadcastAll({
          type: 'mining-started',
          miner: nodeInfo.identity.name,
          minerId: nodeId,
          blockIndex: blockTemplate.index,
        });
        broadcastAll({
          type: 'log',
          msg: `⛏️ ${nodeInfo.identity.name} started mining block #${blockTemplate.index}`,
          logType: 'mining',
        });

        // Tell the miner to start PoW
        ws.send(JSON.stringify({
          type: 'mine-approved',
          blockTemplate,
          difficulty: blockchain.difficulty,
        }));
        break;
      }

      // ── Miner submits mined block ────────────────────────
      case 'block-mined': {
        const minedBlock = msg.block;

        // Server validates the block first
        const hashData = minedBlock.index + minedBlock.previousHash + minedBlock.timestamp +
          JSON.stringify(minedBlock.transactions) + minedBlock.nonce;
        const expectedHash = sha256(hashData);
        const meetsTarget = expectedHash.substring(0, blockchain.difficulty) === '0'.repeat(blockchain.difficulty);
        const linksCorrectly = minedBlock.previousHash === getLatestBlock().hash;

        if (!meetsTarget || !linksCorrectly || expectedHash !== minedBlock.hash) {
          ws.send(JSON.stringify({ type: 'block-invalid', reason: 'Block failed server validation' }));
          // Reset statuses
          for (const [, n] of connectedNodes) {
            n.status = 'idle';
            n.lastMessage = '❌ Invalid block submitted';
          }
          broadcastAll({ type: 'nodes-updated', nodes: getNodesInfo() });
          return;
        }

        // Update miner status
        nodeInfo.status = 'synced';
        nodeInfo.lastMessage = '📡 Broadcasting block…';
        nodeInfo.blocksValidated++;

        broadcastAll({
          type: 'block-broadcast',
          block: minedBlock,
          miner: nodeInfo.identity.name,
          attempts: msg.attempts,
        });
        broadcastAll({
          type: 'log',
          msg: `💎 ${nodeInfo.identity.name} mined block #${minedBlock.index} in ${msg.attempts} attempts`,
          logType: 'success',
        });

        // Start consensus
        const otherNodes = [];
        for (const [, n] of connectedNodes) {
          if (n.id !== nodeId) otherNodes.push(n.id);
        }

        if (otherNodes.length === 0) {
          // Only one node — auto-accept
          blockchain.chain.push(minedBlock);
          broadcastAll({
            type: 'chain-updated',
            chain: blockchain.chain,
          });
          broadcastAll({
            type: 'consensus-complete',
            block: minedBlock,
            accepted: true,
            votes: { accepted: 1, rejected: 0 },
          });
          broadcastAll({
            type: 'log',
            msg: `🔗 Block #${minedBlock.index} auto-accepted (single node network)`,
            logType: 'success',
          });
          for (const [, n] of connectedNodes) {
            n.status = 'synced';
            n.lastMessage = '🔗 Chain synced';
          }
          broadcastAll({ type: 'nodes-updated', nodes: getNodesInfo() });
          consensusState = null;
        } else {
          // Multiple nodes — request validation from each
          consensusState = {
            block: minedBlock,
            minerNodeId: nodeId,
            votes: new Map(),
            requiredNodes: otherNodes,
            resolved: false,
          };
          // Miner auto-accepts
          consensusState.votes.set(nodeId, 'accepted');

          // Send validation requests to other nodes one by one (with stagger)
          let delay = 0;
          for (const otherId of otherNodes) {
            setTimeout(() => {
              for (const [, n] of connectedNodes) {
                if (n.id === otherId) {
                  n.status = 'validating';
                  n.lastMessage = '🔍 Validating block…';
                }
              }
              broadcastAll({ type: 'nodes-updated', nodes: getNodesInfo() });
              broadcastAll({
                type: 'log',
                msg: `🔍 ${getNodeName(otherId)} is validating block #${minedBlock.index}…`,
                logType: 'consensus',
              });
              sendToNode(otherId, {
                type: 'validate-request',
                block: minedBlock,
              });
            }, delay);
            delay += 600;
          }
        }

        broadcastAll({ type: 'nodes-updated', nodes: getNodesInfo() });
        break;
      }

      // ── Node responds to validation request ──────────────
      case 'validate-response': {
        if (!consensusState || consensusState.resolved) return;

        consensusState.votes.set(nodeId, msg.accepted ? 'accepted' : 'rejected');

        // Update node status
        nodeInfo.status = msg.accepted ? 'synced' : 'idle';
        nodeInfo.lastMessage = msg.accepted ? '✅ Block accepted' : '❌ Block rejected';
        if (msg.accepted) nodeInfo.blocksValidated++;

        broadcastAll({
          type: 'consensus-vote',
          node: nodeInfo.identity.name,
          nodeId,
          accepted: msg.accepted,
        });
        broadcastAll({
          type: 'log',
          msg: `${msg.accepted ? '✅' : '❌'} ${nodeInfo.identity.name}: ${msg.accepted ? 'accepted' : 'rejected'} block #${consensusState.block.index}`,
          logType: 'consensus',
        });
        broadcastAll({ type: 'nodes-updated', nodes: getNodesInfo() });

        // Check if all votes are in
        const totalRequired = consensusState.requiredNodes.length;
        const totalVotesFromPeers = consensusState.requiredNodes.filter(
          id => consensusState.votes.has(id)
        ).length;

        if (totalVotesFromPeers >= totalRequired) {
          // Tally
          let acceptCount = 0, rejectCount = 0;
          for (const [, vote] of consensusState.votes) {
            if (vote === 'accepted') acceptCount++;
            else rejectCount++;
          }

          const accepted = acceptCount > rejectCount;
          consensusState.resolved = true;

          if (accepted) {
            blockchain.chain.push(consensusState.block);
            for (const [, n] of connectedNodes) {
              n.status = 'synced';
              n.lastMessage = '🔗 Chain synced';
            }
          } else {
            // Block rejected — restore pending transactions
            blockchain.pendingTransactions.push(...consensusState.block.transactions);
            for (const [, n] of connectedNodes) {
              n.status = 'idle';
              n.lastMessage = '❌ Block rejected by network';
            }
          }

          broadcastAll({ type: 'nodes-updated', nodes: getNodesInfo() });
          broadcastAll({
            type: 'chain-updated',
            chain: blockchain.chain,
          });
          broadcastAll({
            type: 'consensus-complete',
            block: consensusState.block,
            accepted,
            votes: { accepted: acceptCount, rejected: rejectCount },
          });
          broadcastAll({
            type: 'log',
            msg: accepted
              ? `🔗 Consensus reached — Block #${consensusState.block.index} added (${acceptCount}/${acceptCount + rejectCount} approved)`
              : `❌ Block #${consensusState.block.index} rejected by network (${rejectCount}/${acceptCount + rejectCount} rejected)`,
            logType: accepted ? 'success' : 'warning',
          });

          if (!accepted) {
            broadcastAll({
              type: 'pending-updated',
              pendingTransactions: blockchain.pendingTransactions,
            });
          }

          consensusState = null;
        }
        break;
      }

      // ── Mining progress (relay to all) ───────────────────
      case 'mining-progress': {
        broadcast({
          type: 'mining-progress',
          nonce: msg.nonce,
          hash: msg.hash,
          miner: nodeInfo.identity.name,
        }, ws); // Don't echo back to sender
        break;
      }
    }
  });

  // ── Handle disconnect ──────────────────────────────────────
  ws.on('close', () => {
    const name = nodeInfo.identity.name;
    connectedNodes.delete(ws);
    console.log(`❌ ${name} disconnected (${connectedNodes.size} total nodes)`);

    // If this node had a pending consensus vote, auto-reject
    if (consensusState && !consensusState.resolved && consensusState.requiredNodes.includes(nodeId)) {
      if (!consensusState.votes.has(nodeId)) {
        consensusState.votes.set(nodeId, 'rejected');
        // Re-check consensus
        const totalRequired = consensusState.requiredNodes.length;
        const totalVotesFromPeers = consensusState.requiredNodes.filter(
          id => consensusState.votes.has(id)
        ).length;
        if (totalVotesFromPeers >= totalRequired) {
          let acceptCount = 0, rejectCount = 0;
          for (const [, vote] of consensusState.votes) {
            if (vote === 'accepted') acceptCount++;
            else rejectCount++;
          }
          const accepted = acceptCount > rejectCount;
          consensusState.resolved = true;
          if (accepted) {
            blockchain.chain.push(consensusState.block);
          } else {
            blockchain.pendingTransactions.push(...consensusState.block.transactions);
          }
          for (const [, n] of connectedNodes) {
            n.status = 'synced';
            n.lastMessage = accepted ? '🔗 Chain synced' : '❌ Block rejected';
          }
          broadcastAll({ type: 'nodes-updated', nodes: getNodesInfo() });
          broadcastAll({ type: 'chain-updated', chain: blockchain.chain });
          broadcastAll({
            type: 'consensus-complete',
            block: consensusState.block,
            accepted,
            votes: { accepted: acceptCount, rejected: rejectCount },
          });
          if (!accepted) {
            broadcastAll({ type: 'pending-updated', pendingTransactions: blockchain.pendingTransactions });
          }
          consensusState = null;
        }
      }
    }

    broadcastAll({ type: 'nodes-updated', nodes: getNodesInfo() });
    broadcastAll({
      type: 'log',
      msg: `🔴 ${name} left the network`,
      logType: 'warning',
    });
  });
});

function getNodeName(nodeId) {
  for (const [, info] of connectedNodes) {
    if (info.id === nodeId) return info.identity.name;
  }
  return 'Unknown';
}

// ── Start ────────────────────────────────────────────────────
server.listen(PORT, () => {
  console.log(`\n  ⛓️  BlockTodo Server running at http://localhost:${PORT}`);
  console.log(`  📡 WebSocket ready for node connections\n`);
});
