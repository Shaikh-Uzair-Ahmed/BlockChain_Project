# BlockTodo — Blockchain-Powered Task Manager

A decentralized todo list application powered by a Proof-of-Work blockchain with real multi-node consensus via WebSockets.

## Features

- **Decentralized Tasks**: Add, complete, and delete tasks by processing them as blockchain transactions.
- **Real Multi-Node Consensus**: Each connected browser tab acts as a real independent node in the network.
- **Proof-of-Work Mining**: Mine blocks directly in the browser with live nonce and hash calculation visualizations.
- **Validation Requests**: When a block is mined, other nodes must manually **Accept** or **Reject** the block before it is added to the chain.
- **Blockchain Explorer**: Inspect the full chain history, including blocks, nonces, miners, and raw transaction data.
- **Premium UI**: Dark theme, glassmorphism, responsive grid layout, and subtle micro-animations.

## Project Structure

```text
blockchain-todo/
├── server.js          # Node.js WebSocket server (Source of truth & consensus aggregator)
├── package.json       # Project dependencies (ws)
├── .gitignore         # Excludes node_modules from git
├── README.md          # Project documentation
└── public/            # Static files served to the browser clients
    ├── index.html     # UI structure, connection overly, validation panel
    ├── index.css      # Styling, layout, animations
    ├── blockchain.js  # Client-side Block class containing the PoW mining logic
    └── app.js         # WebSocket client application logic and DOM manipulation
```

## Setup & Running

1. **Install Dependencies**
   ```bash
   npm install
   ```

2. **Start the Server**
   ```bash
   npm start
   ```
   The server will start at `http://localhost:8080`.

## How to Test Multi-Node Consensus

1. Keep the server running at `http://localhost:8080`.
2. **Open Tab 1** in your browser. You will be assigned to a network node (e.g., **Node Alpha**).
3. **Open Tab 2** in your browser. You will be assigned to another network node (e.g., **Node Beta**).
4. In **Tab 1**, add some tasks to the pending pool via the input field and click **Mine Block**.
5. Tab 1 will begin the Proof-of-Work mining process locally.
6. Once the block is mined, **Tab 2** will receive a **🔍 Validation Request** containing the block details.
7. Click **✅ Accept** on Tab 2.
8. The server will tally the votes. Once consensus is reached, the block will be permanently added to the chain and the UIs on both tabs will update simultaneously!

## Technologies Used

- **Frontend**: HTML5, Vanilla CSS, Vanilla JavaScript
- **Backend**: Node.js, `ws` (WebSockets)
- **Cryptography**: Web Crypto API for SHA-256 Hashing
