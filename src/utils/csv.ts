import { downloadBlob } from './download'

// CSV の書き出し（要件 6.13・16.5）。
// - 表計算ソフトで数式として実行されないよう、= + - @ タブ 改行 で始まる文字列の先頭に ' を付ける
// - Excel で文字化けしないよう UTF-8 の BOM を付け、改行は CRLF
// - 値のない欄（null・undefined）は「未取得」と書く（0 にしない）。空文字は「該当なし」の空欄
// - 表の後に 1 行空けて出典・取得日時などを書く

export type CsvCell = string | number | null | undefined

export const CSV_MISSING = '未取得'

const FORMULA_START = /^[=+\-@\t\r\n]/

/** 1 つの欄を CSV の値にする */
export function csvCell(v: CsvCell): string {
  if (v === null || v === undefined || (typeof v === 'number' && !Number.isFinite(v))) return CSV_MISSING
  let s = typeof v === 'number' ? String(v) : v
  if (typeof v === 'string') {
    if (FORMULA_START.test(s)) s = `'${s}`
  }
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export interface CsvTable {
  header: string[]
  rows: CsvCell[][]
  /** 表の後に書く出典・注記（1 行ずつ） */
  notes?: string[]
}

export function toCsv({ header, rows, notes = [] }: CsvTable): string {
  // 見出しも利用者の入力（条件検索の項目名など）を含みうるため同じ処理を通す
  const lines = [header, ...rows].map((r) => r.map(csvCell).join(','))
  if (notes.length) lines.push('', ...notes.map((n) => csvCell(n)))
  return `${lines.join('\r\n')}\r\n`
}

export function downloadCsv(fileName: string, table: CsvTable) {
  downloadBlob(fileName, new Blob(['﻿', toCsv(table)], { type: 'text/csv;charset=utf-8' }))
}
