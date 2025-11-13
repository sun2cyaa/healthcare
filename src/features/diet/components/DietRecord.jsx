// src/features/diet/components/DietRecord.jsx
import React, { useState, useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import PieChartSection from "./PieChart";
import FoodAddModal from "./FoodAddModal";
import { storage } from "../../../utils/storage";
import styles from "../css/DietRecord.module.css";

function fmtLocal(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/* ===== 게스트 관리 설정: 기본값 보정 + 마이그레이션 ===== */
const GM_KEYS = ["guestManagementDB", "guestManagement", "guestmangementDB"];
const DEFAULT_GM = { version: 1, diet: { maxRecords: 10 } };

function ensureGuestMgmt() {
  let obj = null;
  for (const k of GM_KEYS) {
    const v = storage.get(k);
    if (v && typeof v === "object" && !Array.isArray(v)) {
      obj = { ...v };
      break;
    }
  }
  if (!obj) {
    storage.set("guestManagementDB", DEFAULT_GM);
    return DEFAULT_GM;
  }
  const out = { version: obj.version ?? 1, ...obj };
  if (!out.diet || typeof out.diet !== "object") out.diet = {};
  const cur = Number(out.diet.maxRecords);
  const legacy = Number(out.dietMax);
  if (!(Number.isFinite(cur) && cur >= 0)) {
    if (Number.isFinite(legacy) && legacy >= 0) out.diet.maxRecords = legacy;
    else out.diet.maxRecords = DEFAULT_GM.diet.maxRecords;
  }
  storage.set("guestManagementDB", out); // 정규화 저장
  return out;
}
function readDietMaxRecords() {
  const gm = ensureGuestMgmt();
  const n = Number(gm?.diet?.maxRecords);
  return Number.isFinite(n) && n >= 0 ? n : DEFAULT_GM.diet.maxRecords;
}
/* ===================================== */

function loadUserFoods(userKey) {
  const all = storage.get("dietRecords") || {};
  if (userKey === "guest") {
    if (Array.isArray(all)) return all;
    return all.guest || [];
  }
  if (Array.isArray(all)) return [];
  return all[userKey] || [];
}

function saveUserFoods(userKey, nextFoods) {
  const all = storage.get("dietRecords") || {};
  if (userKey === "guest") {
    if (Array.isArray(all)) {
      storage.set("dietRecords", nextFoods);
    } else {
      all.guest = nextFoods;
      storage.set("dietRecords", all);
    }
    return;
  }
  if (Array.isArray(all)) {
    const obj = { guest: Array.isArray(all) ? all : [] };
    obj[userKey] = nextFoods;
    storage.set("dietRecords", obj);
  } else {
    all[userKey] = nextFoods;
    storage.set("dietRecords", all);
  }
}

export default function DietRecord() {
  const [userKey, setUserKey] = useState("guest");
  const today = fmtLocal(new Date());
  const [date, setDate] = useState(today);
  const [searchParams] = useSearchParams();

  const DEFAULT_TABS = ["전체", "아침", "점심", "저녁", "간식"];
  const [mealTabs, setMealTabs] = useState(DEFAULT_TABS);
  const [activeTab, setActiveTab] = useState("전체");

  const [selectedFoods, setSelectedFoods] = useState([]);
  const [openModal, setOpenModal] = useState(false);
  const [guestLimit, setGuestLimit] = useState(readDietMaxRecords());

  useEffect(() => {
    const q = searchParams.get("date");
    if (q && /^\d{4}-\d{2}-\d{2}$/.test(q)) setDate(q);
  }, [searchParams]);

  useEffect(() => {
    const userRaw = storage.get("currentAuth");
    const parsedKey =
      userRaw?.userKey || userRaw?.username || userRaw?.id || "guest";
    setUserKey(parsedKey);

    if (parsedKey !== "guest" && userRaw) {
      const allData = storage.get("dietRecords") || {};
      const rawUser = userRaw.username || userRaw.id;
      if (!Array.isArray(allData) && allData[rawUser] && rawUser !== parsedKey) {
        const merged = [...(allData[parsedKey] || []), ...allData[rawUser]];
        allData[parsedKey] = merged;
        delete allData[rawUser];
        storage.set("dietRecords", allData);
      }
    }

    setSelectedFoods(loadUserFoods(parsedKey));
    setGuestLimit(readDietMaxRecords());

    const savedTabs = storage.get(`dietMealTabs::${parsedKey}`);
    if (savedTabs) {
      const merged = Array.from(
        new Set(["전체", ...savedTabs.filter((t) => t && t !== "전체")])
      );
      setMealTabs(merged);
    } else {
      setMealTabs(DEFAULT_TABS);
    }

    // 다른 탭에서 관리자 설정 변경 감지
    const onStorage = (e) => {
      if (GM_KEYS.includes(e.key)) setGuestLimit(readDietMaxRecords());
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const foodsForSelectedDate = selectedFoods.filter((f) => f.date === date);
  const foodsForView = foodsForSelectedDate.filter((f) =>
    activeTab === "전체" ? true : f.mealType === activeTab
  );

  const totalNutrition = foodsForView.reduce(
    (acc, food) => {
      const q = food.quantity || 1;
      acc.cal += (Number(food.energy) || 0) * q;
      acc.protein += (Number(food.protein) || 0) * q;
      acc.fat += (Number(food.fat) || 0) * q;
      acc.carb += (Number(food.carb) || 0) * q;
      return acc;
    },
    { cal: 0, protein: 0, fat: 0, carb: 0 }
  );

  const addFoodConfirmed = ({ selectedFood, quantity, date, time }) => {
    const firstRealTab = mealTabs.find((t) => t !== "전체") || "아침";
    const mealType = activeTab !== "전체" ? activeTab : firstRealTab;

    const foodWithMeta = {
      id: Date.now(),
      ...selectedFood,
      date: fmtLocal(new Date(date)),
      time,
      quantity,
      mealType,
    };

    if (userKey === "guest") {
      const limit = readDietMaxRecords(); // 항상 최신값으로 체크
      const current = loadUserFoods("guest");
      if (Number.isFinite(limit) && limit >= 0 && current.length >= limit) {
        alert(`게스트는 최대 ${limit}개까지 저장할 수 있습니다. 관리자 설정 변경 또는 회원가입 후 이용하세요.`);
        setOpenModal(false);
        return;
      }
      const updated = [...current, foodWithMeta];
      saveUserFoods("guest", updated);
      setSelectedFoods(updated);
      setOpenModal(false);
      return;
    }

    const current = loadUserFoods(userKey);
    const updated = [...current, foodWithMeta];
    saveUserFoods(userKey, updated);
    setSelectedFoods(updated);
    setOpenModal(false);
  };

  const handleDeleteFood = (id) => {
    const updated = selectedFoods.filter((f) => f.id !== id);
    saveUserFoods(userKey, updated);
    setSelectedFoods(updated);
  };

  const handleAddCategory = () => {
    const name = prompt("추가할 식사 카테고리 이름을 입력하세요 (예: 야식, 운동후 등)");
    const raw = (name || "").trim();
    if (!raw) return;
    if (raw.length > 12) return alert("카테고리명은 12자 이하로 입력해주세요.");
    if (raw === "전체") return alert("'전체'는 사용할 수 없습니다.");
    if (mealTabs.includes(raw)) return alert("이미 존재하는 카테고리입니다.");

    const nextTabs = [...mealTabs, raw];
    setMealTabs(nextTabs);
    setActiveTab(raw);
    storage.set(`dietMealTabs::${userKey}`, nextTabs.filter((t) => t !== "전체"));
  };

  return (
    <div className={styles.dietRecordContainer}>
      <div className={styles.dietLeftPanel}>
        <h2>🍽️ 식단 기록</h2>

        {userKey === "guest" && (
          <div className={styles.guestNotice}>
            게스트 저장 한도: <b>{guestLimit}</b>개.{" "}
            <a href="/signup">회원가입</a> 시 제한 해제.
          </div>
        )}

        <div className={styles.formSection}>
          <label>
            날짜:&nbsp;
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </label>
        </div>

        <div className={styles.mealTabs}>
          {mealTabs.map((tab) => (
            <button
              key={tab}
              type="button"
              aria-pressed={tab === activeTab}
              className={`${styles.tab} ${tab === activeTab ? styles.active : ""}`}
              onClick={() => setActiveTab(tab)}
            >
              {tab}
            </button>
          ))}
          <button
            type="button"
            className={`${styles.tab} ${styles.add}`}
            onClick={handleAddCategory}
          >
            + 카테고리 추가
          </button>
        </div>

        <div>
          <button type="button" onClick={() => setOpenModal(true)}>음식 추가</button>
        </div>

        <div className={styles.recordedFoods}>
          <h3>📌 {date} — {activeTab} 보기</h3>
          {foodsForView.length === 0 ? (
            <p>기록된 식단이 없습니다.</p>
          ) : (
            <ul>
              {foodsForView.map((food) => (
                <li key={food.id}>
                  <strong>{food.mealType}</strong> - {food.name} ({food.quantity}개)
                  <br />
                  기록시각: {food.time}
                  <br />
                  칼로리: {(food.energy * food.quantity).toFixed(2)} kcal /
                  단백질: {(food.protein * food.quantity).toFixed(2)} g /
                  지방: {(food.fat * food.quantity).toFixed(2)} g /
                  탄수화물: {(food.carb * food.quantity).toFixed(2)} g
                  <button type="button" onClick={() => handleDeleteFood(food.id)} style={{ marginLeft: 10 }}>
                    삭제
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <div className={styles.dietRightPanel}>
        <PieChartSection data={totalNutrition} />
      </div>

      <FoodAddModal
        open={openModal}
        onClose={() => setOpenModal(false)}
        onConfirm={addFoodConfirmed}
        baseDate={date}
      />
    </div>
  );
}
