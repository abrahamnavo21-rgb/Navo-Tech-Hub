// Keeps downloaded courses and study progress on this device (IndexedDB).
(function () {
  let opening;
  const open = () => (opening ||= new Promise((resolve, reject) => {
    const req = indexedDB.open("navo-courses", 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore("courses", { keyPath: "id" });
      req.result.createObjectStore("progress", { keyPath: "id" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => { opening = null; reject(req.error); };
  }));
  async function run(store, mode, action) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(store, mode);
      const req = action(tx.objectStore(store));
      tx.oncomplete = () => resolve(req.result);
      tx.onabort = tx.onerror = () => reject(tx.error || req.error);
    });
  }
  window.CourseStore = {
    courses: () => run("courses", "readonly", (s) => s.getAll()),
    saveCourse: (course) => run("courses", "readwrite", (s) => s.put(course)),
    removeCourse: (id) => run("courses", "readwrite", (s) => s.delete(id)),
    progress: () => run("progress", "readonly", (s) => s.getAll()),
    saveProgress: (p) => run("progress", "readwrite", (s) => s.put(p)),
  };
})();
