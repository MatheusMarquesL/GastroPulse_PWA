(function (g) {
  'use strict';
  const DB_NAME = 'gastropulse';
  const DB_VERSION = 2;
  const STORES = ['restaurantes', 'pratos', 'pedidos', 'outbox', 'favoritos', 'cupons'];
  let dbPromise = null;

  function open() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('restaurantes')) db.createObjectStore('restaurantes', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('pratos')) {
          const s = db.createObjectStore('pratos', { keyPath: 'id' });
          s.createIndex('categoria', 'categoria');
        }
        if (!db.objectStoreNames.contains('pedidos')) {
          const s = db.createObjectStore('pedidos', { keyPath: 'id' });
          s.createIndex('criadoEm', 'criadoEm');
        }
        if (!db.objectStoreNames.contains('outbox')) db.createObjectStore('outbox', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('favoritos')) db.createObjectStore('favoritos', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('cupons')) db.createObjectStore('cupons', { keyPath: 'id' });
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onversionchange = () => { db.close(); dbPromise = null; };
        resolve(db);
      };
      req.onerror = () => { dbPromise = null; reject(req.error); };
    });
    return dbPromise;
  }

  function wrap(req) {
    return new Promise((resolve, reject) => {
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function tx(store, mode, fn) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const t = db.transaction(store, mode);
      let result;
      Promise.resolve(fn(t.objectStore(store))).then((r) => { result = r; });
      t.oncomplete = () => resolve(result);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error);
    });
  }

  const GPDB = {
    STORES,
    open,
    get: (store, key) => tx(store, 'readonly', (s) => wrap(s.get(key))),
    getAll: (store) => tx(store, 'readonly', (s) => wrap(s.getAll())),
    count: (store) => tx(store, 'readonly', (s) => wrap(s.count())),
    put: (store, value) => tx(store, 'readwrite', (s) => wrap(s.put(value))),
    del: (store, key) => tx(store, 'readwrite', (s) => wrap(s.delete(key))),
    clear: (store) => tx(store, 'readwrite', (s) => wrap(s.clear())),

    bulkPut: (store, values) => tx(store, 'readwrite', (s) => { values.forEach((v) => s.put(v)); }),
    uid: (prefix = 'id') => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
  };
  g.GPDB = GPDB;
})(typeof self !== 'undefined' ? self : globalThis);
