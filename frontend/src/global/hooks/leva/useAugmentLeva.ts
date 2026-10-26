import { button, folder, useControls } from 'leva';
import { useNetworkStore } from '@/features/network/stores/useNetworkStore';
import { DEFAULT_MAX_RANK, upgrades, WEAPON_PATHS } from '@/features/progression/catalog';
import { useProgressionStore } from '@/features/progression/useProgressionStore';
import type { CapstoneUpgradeId, MasteryUpgradeId, UpgradeId } from '@/features/progression/types';
import { useWeaponInputStore } from '@/features/weapon/stores/useWeaponInputStore';
import type { SecondaryWeaponId } from '@/features/weapon/weaponDefs';

// 증강 테스트용 지급 패널. 증강은 서버가 소유하므로 여기서는 요청만 보내고,
// 서버가 개발 모드 사용자에게만 적용한 뒤 일반 증강과 같은 상태 스냅샷으로 돌려준다.
const maxRankOf = (id: UpgradeId) => upgrades[id].maxRank ?? DEFAULT_MAX_RANK;
const CAPSTONES = (Object.keys(upgrades) as UpgradeId[]).filter((id): id is CapstoneUpgradeId => id.startsWith('ULT_'));
// 드롭다운에는 일반 증강만 둔다. 종결 무기와 그 전용 강화는 Weapon Grant 폴더의 버튼으로 지급한다.
const GENERAL = (Object.keys(upgrades) as UpgradeId[])
  .filter(id => id !== 'HEAL' && !id.startsWith('ULT_') && !id.startsWith('MASTER_'));
// 값은 증강 id 그대로 쓰고 표시 이름만 붙인다.
const OPTIONS = Object.fromEntries(GENERAL.map(id => [`${upgrades[id].name} (${upgrades[id].category})`, id]));
const MASTERY_OF: Partial<Record<SecondaryWeaponId, MasteryUpgradeId>> = {
  LASER: 'MASTER_LASER', GATLING: 'MASTER_GATLING', RPG: 'MASTER_RPG', SNIPER: 'MASTER_SNIPER', KATANA: 'MASTER_KATANA',
};
const LEVEL_UP_EXPERIENCE = 100000;

// leva는 입력을 전역 저장소에 경로별로 보관하고, 핫 리로드 뒤에도 예전 선택지와 핸들러를 그대로 쓸 수 있다.
// 그래서 선택값을 ref나 onChange로 따로 들고 있지 않고 버튼을 누르는 순간 저장소에서 읽는다.
// 선택지 구성이 바뀌면 이 경로 이름도 바꿔 예전 입력이 재사용되지 않게 한다.
const AUGMENT_FOLDER = 'Augment Grant';
const WEAPON_FOLDER = 'Weapon Grant';

// 여러 증강을 한 메시지로 보낸다. 서버의 요청 횟수 제한에 일괄 지급이 잘리지 않게 하기 위해서다.
const grant = (ranks: Partial<Record<UpgradeId, number>>) => useNetworkStore.getState().grantProgression?.({ ranks });

// 보조무기 슬롯을 지정한 무기로 바꾸고 바로 그 슬롯을 든다. null이면 권총으로 되돌린다.
const equipSecondary = (capstone: CapstoneUpgradeId | null) => {
  grant(Object.fromEntries(CAPSTONES.map(id => [id, id === capstone ? 1 : 0])));
  useWeaponInputStore.getState().requestWeaponSwitch('PISTOL');
};

// 지금 든 종결 무기의 갈래 강화를 한 단계 올린다. 서버가 반대쪽 갈래를 지운다.
const raiseHeldWeaponPath = (index: 0 | 1) => {
  const { stats, upgradeRanks } = useProgressionStore.getState().snapshot;
  const path = WEAPON_PATHS[stats.secondaryWeapon]?.[index];
  if (!path) return;
  grant({ [path]: Math.min(maxRankOf(path), (upgradeRanks[path] ?? 0) + 1) });
};

// 지금 든 종결 무기의 전용 강화 랭크를 바꾼다. 서버가 알려준 보조무기를 기준으로 하므로 다른 증강과 섞이지 않는다.
const setHeldWeaponMastery = (nextRank: (current: number, max: number) => number) => {
  const { stats, upgradeRanks } = useProgressionStore.getState().snapshot;
  const mastery = MASTERY_OF[stats.secondaryWeapon];
  if (!mastery) return;
  grant({ [mastery]: nextRank(upgradeRanks[mastery] ?? 0, maxRankOf(mastery)) });
};

export const useAugmentLeva = () => {
  useControls(() => ({
    [AUGMENT_FOLDER]: folder({
      augment: { value: GENERAL[0], options: OPTIONS },
      rank: { value: 1, min: 0, max: DEFAULT_MAX_RANK, step: 1 },
      // 0이면 그 증강을 뺀다. 최대 랭크를 넘는 값은 서버가 자른다.
      'set rank': button((get) => grant({ [get(`${AUGMENT_FOLDER}.augment`) as UpgradeId]: get(`${AUGMENT_FOLDER}.rank`) as number })),
      // 갈래(넷 중 하나) 증강은 서로 지우므로 일괄 지급에서 뺀다. 필요하면 드롭다운으로 하나만 지급한다.
      'max all': button(() => grant(Object.fromEntries(GENERAL.filter(id => !id.startsWith('GRENADE_') || id === 'GRENADE_POWER')
        .map(id => [id, maxRankOf(id)])))),
      'clear all': button(() => grant(Object.fromEntries(
        Object.keys(useProgressionStore.getState().snapshot.upgradeRanks).map(id => [id, 0])))),
      // 실제 레벨업과 같은 경로로 증강 선택 카드를 띄운다.
      '+1 level': button(() => {
        const { experience, experienceToNext } = useProgressionStore.getState().snapshot;
        useNetworkStore.getState().grantProgression?.({ experience: Math.max(1, experienceToNext - experience) });
      }),
      '+many levels': button(() => useNetworkStore.getState().grantProgression?.({ experience: LEVEL_UP_EXPERIENCE })),
    }, {
      render: (get) => get('Runtime.scene') === 'EMBER_PLANET',
      collapsed: true,
    }),
    [WEAPON_FOLDER]: folder({
      Pistol: button(() => equipSecondary(null)),
      ...Object.fromEntries(CAPSTONES.map(id => [upgrades[id].name, button(() => equipSecondary(id))])),
      // 아래 셋은 지금 든 종결 무기의 전용 강화에 적용된다. 권총이면 아무 일도 하지 않는다.
      'mastery +1': button(() => setHeldWeaponMastery((current, max) => Math.min(max, current + 1))),
      'mastery max': button(() => setHeldWeaponMastery((_, max) => max)),
      'mastery clear': button(() => setHeldWeaponMastery(() => 0)),
      // 갈래 A/B 순서는 증강 목록(catalog WEAPON_PATHS)과 같다. 예: 레이저는 A 과열, B 집중.
      'path A +1': button(() => raiseHeldWeaponPath(0)),
      'path B +1': button(() => raiseHeldWeaponPath(1)),
    }, {
      render: (get) => get('Runtime.scene') === 'EMBER_PLANET',
      collapsed: true,
    }),
  }));
};
