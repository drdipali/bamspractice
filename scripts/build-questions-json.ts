import * as fs from 'fs';
import * as path from 'path';
import { parseSpreadsheetBuffer } from '../src/utils/spreadsheetHelper';

const csvPath = path.join(__dirname, 'charak_questions.csv');
const raw = fs.readFileSync(csvPath, 'utf8');

console.log('Parsing charak_questions.csv using app parser...');
const result = parseSpreadsheetBuffer(raw, {
  fileName: 'charak_questions.csv',
  defaultSubject: 'Charaka Samhita',
});

console.log('Total parsed rows:', result.totalRows);
console.log('Valid questions extracted:', result.validQuestions.length);
console.log('Parse errors:', result.errors.length);

const chapterCounts: Record<string, number> = {};
const questions = result.validQuestions.map((q, idx) => {
  const ch = q.chapterName || q.ch || 'Charaka Samhita > Sutrasthana > Chapter 1';
  chapterCounts[ch] = (chapterCounts[ch] || 0) + 1;
  return {
    ...q,
    id: `q_ca_${idx + 1}`,
    ch,
    chapterName: ch,
    chapter_mapping: ch,
    is_chapter_verified: true,
    isChapterVerified: true,
  };
});

console.log('Total unique chapters mapped:', Object.keys(chapterCounts).length);
console.log('Top 15 chapters:');
Object.entries(chapterCounts)
  .sort((a, b) => b[1] - a[1])
  .slice(0, 15)
  .forEach(([ch, count]) => console.log(`  ${ch}: ${count}`));

const publicDir = path.join(__dirname, '..', 'public');
if (!fs.existsSync(publicDir)) fs.mkdirSync(publicDir, { recursive: true });

const destPath = path.join(publicDir, 'questions.json');
fs.writeFileSync(destPath, JSON.stringify(questions), 'utf8');
const sizeMb = (fs.statSync(destPath).size / 1024 / 1024).toFixed(2);
console.log(`Saved ${questions.length} questions to ${destPath} (${sizeMb} MB)`);
