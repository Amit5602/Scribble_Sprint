function createCode(length = 6) {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let i = 0; i < length; i += 1) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

function shuffle(array) {
  const copy = [...array];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function parseWordList(input) {
  if (!input) {
    return [];
  }
  if (Array.isArray(input)) {
    return input
      .map((word) => String(word || "").trim().toLowerCase())
      .filter(Boolean);
  }
  return String(input)
    .split(/[\n,]/)
    .map((word) => word.trim().toLowerCase())
    .filter(Boolean);
}

function sanitizeGuess(value) {
  return String(value || "").trim().toLowerCase().replace(/\s+/g, " ");
}

module.exports = {
  createCode,
  shuffle,
  parseWordList,
  sanitizeGuess
};
