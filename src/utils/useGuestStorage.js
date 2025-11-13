import { useEffect, useMemo, useState } from 'react';

const KEY_COUNT = 'totalGuestSaves';
const KEY_DIET = 'dietRecords';
const KEY_TABS = 'dietMealTabs';
const MAX_SAVES = 3;


const readInt = (k, def = 0) => {
  const v = parseInt(sessionStorage.getItem(k) || `${def}`, 10);
  return Number.isFinite(v) ? v : def;
};

const writeInt = (k, n) => sessionStorage.setItem(k, String(n));

const decideType = (count) => {
  if (count === 0) return 'info';
  if (count < MAX_SAVES) return 'progress';
  if (count === MAX_SAVES) return 'warning';
  return 'limit';
};

export default function useGuestStorage() {
  const [totalSaveCount, setTotalSaveCount] = useState(0);
  const [showUpgradeModal, setShowUpgradeModal] = useState(false);
  const [modalType, setModalType] = useState('info');

  useEffect(() => {
    setTotalSaveCount(readInt(KEY_COUNT, 0));
  }, []);

  const isLimitReached = useMemo(() => totalSaveCount >= MAX_SAVES, [totalSaveCount]);

  /**
   * 저장 시도. 콜백은 sync/async 둘 다 지원
   */
  const attemptSave = async (saveCallback, data, saveType = 'general') => {
    if (isLimitReached) {
      setModalType('limit');
      setShowUpgradeModal(true);
      return false;
    }

    const res = await Promise.resolve(saveCallback?.(data));
    if (res) {
      const next = totalSaveCount + 1;
      setTotalSaveCount(next);
      writeInt(KEY_COUNT, next);
      setModalType(decideType(next));
      setShowUpgradeModal(true);
    }
    return !!res;
  };

  /**
   * 게스트→회원 마이그레이션. userKey 필수
   * 반환: 이전한 레코드 개수
   */
  const migrateToLocalStorage = (userKey) => {
    try {
      let migrated = 0;

      // 식단 기록
      const diet = JSON.parse(sessionStorage.getItem(KEY_DIET) || '[]');
      if (diet.length) {
        const all = JSON.parse(localStorage.getItem(KEY_DIET) || '{}');
        all[userKey] = diet;
        localStorage.setItem(KEY_DIET, JSON.stringify(all));
        sessionStorage.removeItem(KEY_DIET);
        migrated += diet.length;
      }

      // 탭 상태
      const tabs = sessionStorage.getItem(KEY_TABS);
      if (tabs) {
        localStorage.setItem(`${KEY_TABS}::${userKey}`, tabs);
        sessionStorage.removeItem(KEY_TABS);
      }

      // 카운트 초기화
      sessionStorage.removeItem(KEY_COUNT);
      setTotalSaveCount(0);

      return migrated;
    } catch (e) {
      console.error('migrateToLocalStorage error', e);
      return 0;
    }
  };

  return {
    // 상태
    totalSaveCount,
    maxGuestSaves: MAX_SAVES,
    remainingSaves: Math.max(0, MAX_SAVES - totalSaveCount),
    isLimitReached,

    // 모달
    showUpgradeModal,
    setShowUpgradeModal,
    modalType,

    // 동작
    attemptSave,
    migrateToLocalStorage,
  };
}
