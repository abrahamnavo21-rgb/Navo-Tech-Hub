/* Keeps checks, field tests and settings on this phone only. */
(function () {
  let db = null;
  function open() {
    db = db || new Promise((ok, bad) => {
      const r = indexedDB.open("navo-farm", 1);
      r.onupgradeneeded = () => { for (const s of ["checks", "trials"]) r.result.createObjectStore(s, { keyPath: "id" }); };
      r.onsuccess = () => ok(r.result);
      r.onerror = () => { db = null; bad(r.error); };
    });
    return db;
  }
  async function act(store, mode, work) {
    const d = await open();
    return new Promise((ok, bad) => {
      const t = d.transaction(store, mode), r = work(t.objectStore(store));
      t.oncomplete = () => ok(r && r.result);
      t.onerror = t.onabort = () => bad(t.error);
    });
  }
  const read = () => { try { return JSON.parse(localStorage.getItem("navo-farm")) || {}; } catch { return {}; } };
  window.FarmStore = {
    save: (store, row) => act(store, "readwrite", (s) => s.put(row)),
    remove: (store, id) => act(store, "readwrite", (s) => s.delete(id)),
    all: async (store) => (await act(store, "readonly", (s) => s.getAll())).sort((a, b) => b.at - a.at),
    settings: read,
    set(change) { try { localStorage.setItem("navo-farm", JSON.stringify({ ...read(), ...change })); } catch { /* private window */ } },
  };
})();
