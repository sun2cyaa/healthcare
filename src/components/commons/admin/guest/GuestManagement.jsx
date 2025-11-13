import React, { useEffect, useState } from "react";
import styles from "./css/GuestManagement.module.css";
import { storage } from "utils/storage";


/** 과거 호환 키 */
const GM_KEYS = ["guestManagementDB", "guestManagement", "guestmangementDB"];

/** 기본값(식단/운동/체중) */
const DEFAULTS = {
  version: 1,
  exercise: { maxRecords: 5 },
  diet:     { maxRecords: 10 },
  weight:   { maxRecords: 10 },
};

/** 정규화 + 마이그레이션 */
function ensureGM() {
  let obj = null;
  for (const k of GM_KEYS) {
    const v = storage.get(k);
    if (v && typeof v === "object" && !Array.isArray(v)) { obj = { ...v }; break; }
  }
  if (!obj) {
    storage.set("guestManagementDB", DEFAULTS);
    return { ...DEFAULTS };
  }
  const out = {
    version: obj.version ?? 1,
    exercise: { ...(obj.exercise || {}) },
    diet:     { ...(obj.diet     || {}) },
    weight:   { ...(obj.weight   || {}) },
  };
  // 레거시 키 보정
  if (out.exercise.maxRecords == null && Number.isFinite(obj.exerciseMax)) out.exercise.maxRecords = Number(obj.exerciseMax);
  if (out.diet.maxRecords     == null && Number.isFinite(obj.dietMax))     out.diet.maxRecords     = Number(obj.dietMax);
  if (out.weight.maxRecords   == null && Number.isFinite(obj.weightMax))   out.weight.maxRecords   = Number(obj.weightMax);
  // 기본값 채움
  ["exercise","diet","weight"].forEach(g=>{
    if (!Number.isFinite(out[g].maxRecords)) out[g].maxRecords = DEFAULTS[g].maxRecords;
  });
  storage.set("guestManagementDB", out);
  return out;
}

export default function GuestManagement() {
  const [gm, setGm] = useState(ensureGM());
  const [savedTick, setSavedTick] = useState(0);

  useEffect(() => {
    const onStorage = (e) => { if (GM_KEYS.includes(e.key)) setGm(ensureGM()); };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const onNum = (path, val) => {
    setGm(p => {
      const next = JSON.parse(JSON.stringify(p));
      const [grp, key] = path;
      next[grp][key] = val === "" ? "" : Number(val);
      return next;
    });
  };

  const toggleUnlimited = (grp, checked) => {
    setGm(p => {
      const next = { ...p, [grp]: { ...p[grp] } };
      next[grp].maxRecords = checked ? -1 : (p[grp].maxRecords < 0 ? DEFAULTS[grp].maxRecords : p[grp].maxRecords);
      return next;
    });
  };

  const save = () => {
    const clean = JSON.parse(JSON.stringify(gm));
    ["exercise","diet","weight"].forEach(grp => {
      let v = clean[grp].maxRecords;
      if (v === "") v = DEFAULTS[grp].maxRecords;
      v = Number(v);
      if (!Number.isFinite(v)) v = DEFAULTS[grp].maxRecords;
      if (v < 0) v = -1; // 무제한
      clean[grp].maxRecords = v;
    });
    storage.set("guestManagementDB", clean);
    setGm(clean);
    setSavedTick(t=>t+1);
  };

  const resetDefaults = () => {
    storage.set("guestManagementDB", DEFAULTS);
    setGm({ ...DEFAULTS });
  };

  const Row = ({ title, grp }) => (
    <div className={styles.row}>
      <div className={styles.colLabel}>
        <b>{title}</b>
        <span className={styles.help}>게스트 저장 총 개수. 음수는 무제한.</span>
      </div>
      <div className={styles.colCtrl}>
        <label className={styles.chk}>
          <input
            type="checkbox"
            checked={Number(gm[grp].maxRecords) < 0}
            onChange={(e)=>toggleUnlimited(grp, e.target.checked)}
          />
          무제한
        </label>
        <input
          className={styles.input}
          type="number"
          min="0"
          step="1"
          disabled={Number(gm[grp].maxRecords) < 0}
          value={Number(gm[grp].maxRecords) < 0 ? "" : gm[grp].maxRecords}
          onChange={(e)=>onNum([grp,"maxRecords"], e.target.value)}
        />
      </div>
    </div>
  );

  return (
    <section className={styles.wrap}>
      <h2 className={styles.title}>게스트 제한 관리</h2>

      <div className={styles.card}>
        <Row title="운동 기록 한도" grp="exercise" />
        <Row title="식단 기록 한도" grp="diet" />
        <Row title="체중 기록 한도" grp="weight" />

        <div className={styles.actions}>
          <button className={styles.saveBtn} onClick={save}>저장</button>
          <button className={styles.resetBtn} onClick={resetDefaults}>기본값 복원</button>
          <span className={styles.savedLabel} key={savedTick}>저장됨</span>
        </div>
      </div>

      <div className={styles.note}>
        <b>적용</b>
        <ul>
          <li>0 이상이면 해당 개수만 허용.</li>
          <li>음수면 무제한. 컴포넌트는 <code>Number.isFinite(limit) && limit ≥ 0</code>일 때만 제한 적용.</li>
          <li>설정은 <code>localStorage.guestManagementDB</code>에 저장.</li>
        </ul>
      </div>
    </section>
  );
}
