// Buffer circular de bytes usado para manter o histórico recente do terminal
// sem estourar a memória. O corte respeita os limites de caracteres UTF-8.
export class CircularBuffer {
  constructor(limit) {
    this.limit = limit;
    this.chunks = [];
    this.bytes = 0;
  }

  push(data) {
    let bytes = Buffer.from(data);
    if (bytes.length > this.limit) {
      let offset = bytes.length - this.limit;
      // Avança até o início de um caractere UTF-8 válido.
      while (offset < bytes.length && (bytes[offset] & 0xc0) === 0x80) offset++;
      bytes = bytes.subarray(offset);
    }
    this.chunks.push(bytes);
    this.bytes += bytes.length;
    while (this.bytes > this.limit) this.bytes -= this.chunks.shift().length;
  }

  text() {
    return Buffer.concat(this.chunks).toString('utf8');
  }
}
