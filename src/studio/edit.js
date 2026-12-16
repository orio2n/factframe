// Editing a spec file from the studio: small operations on the JSON, written back to disk,
// with an undo/redo history. The file stays the single source of truth: every operation
// re-reads it, so edits made in another editor in the meantime are kept.
import { readFile, writeFile } from 'node:fs/promises';
import { describeJsonError } from '../json-error.js';

const FORBIDDEN = new Set(['__proto__', 'prototype', 'constructor']);
const HISTORY = 100;

function checkPath(path) {
  if (!Array.isArray(path)) throw new Error('"path" must be a list of keys and indexes.');
  for (const key of path) {
    if (typeof key === 'number' ? !Number.isInteger(key) || key < 0 : typeof key !== 'string' || FORBIDDEN.has(key)) {
      throw new Error(`Invalid key in path: ${JSON.stringify(key)}.`);
    }
  }
}

/** The container that holds the last key of `path`, created on the way if `create`. */
function parentOf(root, path, create) {
  let node = root;
  for (let i = 0; i < path.length - 1; i += 1) {
    const key = path[i];
    if (node[key] == null || typeof node[key] !== 'object') {
      if (!create) throw new Error(`Nothing at ${path.slice(0, i + 1).join('.')}.`);
      node[key] = typeof path[i + 1] === 'number' ? [] : {};
    }
    node = node[key];
  }
  return node;
}

function listAt(root, path) {
  checkPath(path);
  let node = root;
  for (const key of path) node = node?.[key];
  if (!Array.isArray(node)) throw new Error(`${path.join('.') || 'the spec'} is not a list.`);
  return node;
}

const clone = (value) => JSON.parse(JSON.stringify(value));

/**
 * Apply operations to a spec object, in order:
 * { op: 'set', path, value }            set a value (missing objects on the way are created)
 * { op: 'delete', path }                remove a property or a list item
 * { op: 'insert', path, index, value }  insert into the list at path (index defaults to the end)
 * { op: 'move', path, from, to }        move an item of the list at path
 * { op: 'duplicate', path, index }      copy the item of the list at path, right after it
 */
export function applyOps(spec, ops) {
  if (!Array.isArray(ops) || !ops.length) throw new Error('No operations.');
  for (const op of ops) {
    switch (op?.op) {
      case 'set': {
        checkPath(op.path);
        if (!op.path.length) throw new Error('Cannot replace the whole spec.');
        parentOf(spec, op.path, true)[op.path.at(-1)] = clone(op.value);
        break;
      }
      case 'delete': {
        checkPath(op.path);
        const parent = parentOf(spec, op.path, false);
        const key = op.path.at(-1);
        if (Array.isArray(parent)) parent.splice(key, 1);
        else delete parent[key];
        break;
      }
      case 'insert': {
        const list = listAt(spec, op.path);
        const index = op.index ?? list.length;
        if (index < 0 || index > list.length) throw new Error('Index out of the list.');
        list.splice(index, 0, clone(op.value));
        break;
      }
      case 'move': {
        const list = listAt(spec, op.path);
        if (![op.from, op.to].every((n) => Number.isInteger(n) && n >= 0 && n < list.length)) throw new Error('Index out of the list.');
        list.splice(op.to, 0, ...list.splice(op.from, 1));
        break;
      }
      case 'duplicate': {
        const list = listAt(spec, op.path);
        if (!(op.index >= 0 && op.index < list.length)) throw new Error('Index out of the list.');
        list.splice(op.index + 1, 0, clone(list[op.index]));
        break;
      }
      default:
        throw new Error(`Unknown operation ${JSON.stringify(op?.op)}.`);
    }
  }
  return spec;
}

/** Reads, edits and writes one spec file, and keeps the history for undo and redo. */
export class SpecEditor {
  constructor(file) {
    this.file = file;
    this.undoStack = [];
    this.redoStack = [];
  }

  async text() {
    return readFile(this.file, 'utf8');
  }

  /** The spec as an object, or an error that says where the JSON is broken. */
  async read() {
    const text = await this.text();
    try {
      return { spec: JSON.parse(text.replace(/^﻿/, '')), text };
    } catch {
      const where = describeJsonError(text);
      throw new Error(where
        ? `The spec has a JSON error at line ${where.line}, column ${where.column}: ${where.reason} Fix it in your editor first.`
        : 'The spec is not valid JSON. Fix it in your editor first.');
    }
  }

  async write(spec) {
    await writeFile(this.file, `${JSON.stringify(spec, null, 2)}\n`);
  }

  async apply(ops) {
    const { spec, text } = await this.read();
    applyOps(spec, ops);
    this.undoStack.push(text);
    if (this.undoStack.length > HISTORY) this.undoStack.shift();
    this.redoStack = [];
    await this.write(spec);
    return spec;
  }

  async undo() {
    if (!this.undoStack.length) throw new Error('Nothing to undo.');
    const current = await this.text();
    const previous = this.undoStack.pop();
    this.redoStack.push(current);
    await writeFile(this.file, previous);
    return JSON.parse(previous);
  }

  async redo() {
    if (!this.redoStack.length) throw new Error('Nothing to redo.');
    const current = await this.text();
    const next = this.redoStack.pop();
    this.undoStack.push(current);
    await writeFile(this.file, next);
    return JSON.parse(next);
  }

  get history() {
    return { undo: this.undoStack.length, redo: this.redoStack.length };
  }
}
