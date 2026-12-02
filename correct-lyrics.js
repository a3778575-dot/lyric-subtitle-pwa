"use strict";
const hanTable = typeof module === "object" ? require("./han.js") : SUNO_HAN;

function lyricTokens(rows) {
  return rows.flatMap((row, cue) => {
    const tokens = [];
    let prefix = "";
    for (const char of row.text) {
      if (/[\p{L}\p{N}]/u.test(char)) {
        tokens.push({ key: (hanTable[char] || char.normalize("NFKC")).toLowerCase(), text: prefix + char, cue });
        prefix = "";
      } else if (tokens.length) {
        tokens[tokens.length - 1].text += char;
      } else {
        prefix += char;
      }
    }
    return tokens;
  });
}

function correctLyrics(timing, lyrics) {
  const heard = lyricTokens(timing);
  const official = lyricTokens(lyrics);
  if (!heard.length || !official.length) throw new Error("兩份字幕都需要有歌詞文字。");
  const width = official.length + 1;
  if ((heard.length + 1) * width > 12000000) throw new Error("檔案太長，請按歌曲分開校正。");
  const trace = new Uint8Array((heard.length + 1) * width);
  let prior = new Float64Array(width), next = new Float64Array(width);
  for (let j = 1; j < width; j++) { prior[j] = j; trace[j] = 3; }
  for (let i = 1; i <= heard.length; i++) {
    next[0] = i;
    trace[i * width] = 2;
    for (let j = 1; j < width; j++) {
      const same = heard[i - 1].key === official[j - 1].key;
      const drift = Math.abs(timing[heard[i - 1].cue].start - lyrics[official[j - 1].cue].start);
      const diagonal = prior[j - 1] + (same ? 0 : 1) + Math.min(drift, 8) * 0.00005;
      const drop = prior[j] + 1, insert = next[j - 1] + 1;
      const best = Math.min(diagonal, drop, insert);
      next[j] = best;
      trace[i * width + j] = best === diagonal ? 1 : best === drop ? 2 : 3;
    }
    [prior, next] = [next, prior];
  }
  const output = timing.map(row => ({ ...row, original: row.text, text: "", same: 0, added: 0, removed: 0 }));
  const edits = [];
  const referenceToOutput = new Map();
  const record = (source, target) => {
    if (!referenceToOutput.has(source)) referenceToOutput.set(source, new Set());
    referenceToOutput.get(source).add(target);
  };
  let i = heard.length, j = official.length;
  while (i || j) {
    const move = trace[i * width + j];
    if (move === 1) edits.push([move, heard[--i], official[--j]]);
    else if (move === 2) edits.push([move, heard[--i]]);
    else edits.push([move, null, official[--j], i]);
  }
  for (const [move, h, r, position] of edits.reverse()) {
    if (move === 1) {
      const row = output[h.cue];
      row.text += r.text;
      record(r.cue, h.cue);
      if (h.key === r.key) row.same++;
    } else if (move === 2) {
      output[h.cue].removed++;
    } else {
      const left = heard[position - 1]?.cue;
      const right = heard[position]?.cue;
      const cue = left ?? right;
      output[cue].text += r.text;
      record(r.cue, cue);
      output[cue].added++;
    }
  }
  const split = new Set();
  for (const ids of referenceToOutput.values()) {
    if (ids.size > 1) for (const id of ids) split.add(id);
  }
  for (const [index, row] of output.entries()) {
    row.text = row.text.trim();
    const length = lyricTokens([row]).length;
    row.review = split.has(index) || !length || row.added >= 3 || row.removed >= 3 ||
      row.same / Math.max(length, lyricTokens([{text: row.original}]).length, 1) < .55;
  }
  return output;
}
if (typeof module === "object") module.exports = { correctLyrics, lyricTokens };


