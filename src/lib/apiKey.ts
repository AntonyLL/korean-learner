const storageKey = "korean-learner.apiKey";

export function loadApiKey(): string | null {
  try {
    return localStorage.getItem(storageKey);
  } catch {
    return null;
  }
}

export function saveApiKey(key: string): void {
  try {
    localStorage.setItem(storageKey, key.trim());
  } catch {
    // 浏览器可能禁止写入本地存储。
  }
}

export function clearApiKey(): void {
  try {
    localStorage.removeItem(storageKey);
  } catch {
    // 浏览器可能禁止访问本地存储。
  }
}
