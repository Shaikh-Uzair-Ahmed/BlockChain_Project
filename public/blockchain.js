// ============================================================
// Blockchain Core — Client-side (Browser)
// Handles PoW mining locally, hash calculation via Web Crypto API
// ============================================================

class Block {
  constructor(index, timestamp, transactions, previousHash = '') {
    this.index = index;
    this.timestamp = timestamp;
    this.transactions = transactions;
    this.previousHash = previousHash;
    this.nonce = 0;
    this.hash = '';
    this.miner = '';
  }

  async calculateHash() {
    const data = this.index + this.previousHash + this.timestamp +
      JSON.stringify(this.transactions) + this.nonce;
    const encoder = new TextEncoder();
    const dataBuffer = encoder.encode(data);
    const hashBuffer = await crypto.subtle.digest('SHA-256', dataBuffer);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
  }

  async mineBlock(difficulty, minerName, onProgress) {
    const target = '0'.repeat(difficulty);
    let attempts = 0;
    while (true) {
      this.hash = await this.calculateHash();
      attempts++;
      if (attempts % 50 === 0 && onProgress) {
        onProgress(this.nonce, this.hash);
        await new Promise(r => setTimeout(r, 0)); // yield to UI
      }
      if (this.hash.substring(0, difficulty) === target) {
        this.miner = minerName;
        return { attempts, hash: this.hash };
      }
      this.nonce++;
    }
  }
}

// Make globally available
window.Block = Block;
