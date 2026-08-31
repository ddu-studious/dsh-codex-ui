// Node 25 exposes an incomplete localStorage object when no backing file is
// configured. Integration tests require the complete synchronous Storage API.
const values = new Map<string, string>()
const storage: Storage = {
  get length() { return values.size },
  clear() { values.clear() },
  getItem(key) { return values.get(key) ?? null },
  key(index) { return [...values.keys()][index] ?? null },
  removeItem(key) { values.delete(key) },
  setItem(key, value) { values.set(String(key), String(value)) },
}
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage })
Object.defineProperty(window, 'localStorage', { configurable: true, value: storage })
