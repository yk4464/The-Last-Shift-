import { EventBus } from '../utils/EventBus';

export interface ObjectiveStep {
  id: string;
  title: string;
  description: string;
}

export const OBJECTIVE_STEPS: ObjectiveStep[] = [
  {
    id: 'obj_inspect_reception',
    title: '检查前台安保台',
    description: '凌晨 2:13 全馆断电。用手电筒 [F] 照路，阅读前台上的《夜班指令》。'
  },
  {
    id: 'obj_find_key_and_fuse',
    title: '寻找维修钥匙与备用保险丝',
    description: '搜查西侧的诊疗室找维修钥匙，再搜查东侧的储藏室找备用保险丝。'
  },
  {
    id: 'obj_restore_power',
    title: '在配电室恢复备用电力',
    description: '解开地下服务走廊（东侧）的门锁，把配电室的断路器调到 120V（A1 + C3 回路）。'
  },
  {
    id: 'obj_investigate_lab',
    title: '调查研究室',
    description: '部分电力已恢复。进入西侧研究室，取回二级门禁卡，并找出安保键盘的密码。'
  },
  {
    id: 'obj_unlock_security',
    title: '解锁北侧安保室（密码：2413）',
    description: '用蹲下 [Ctrl]、躲进储物柜 [E] 或投掷诱饵 [G] 甩开试验体 09，然后在安保室键盘输入密码 2413。'
  },
  {
    id: 'obj_collect_master_card',
    title: '取回主控门禁卡与净化密码',
    description: '在安保室拿到安全主管 Mercer 的主控门禁卡，再查安保终端上的净化密码 7904。'
  },
  {
    id: 'obj_activate_exit',
    title: '解锁北侧隔离气闸出口',
    description: '抵达北侧最终出口区，插入两张门禁卡，在气闸控制台上输入净化密码 7904。'
  },
  {
    id: 'obj_escape_facility',
    title: '从敞开的气闸撤离',
    description: '隔离防爆门已经开启，警报声正在把试验体 09 引过来！与外部舱门互动逃出去。'
  }
];

export interface ProgressionFlags {
  readReceptionNote: boolean;
  hasMaintenanceKey: boolean;
  hasReplacementFuse: boolean;
  powerRestored: boolean;
  hasLevel2Card: boolean;
  foundKeypadClue: boolean;
  securityUnlocked: boolean;
  hasMasterCard: boolean;
  exitReady: boolean;
}

export class ObjectiveManager {
  private currentIndex = 0;
  private completedIds: Set<string> = new Set();

  constructor(private readonly events: EventBus) {}

  evaluateProgression(flags: ProgressionFlags): ObjectiveStep {
    let targetIndex = 0;

    if (flags.readReceptionNote || flags.hasMaintenanceKey || flags.hasReplacementFuse) {
      this.completedIds.add('obj_inspect_reception');
      targetIndex = 1;
    }

    if ((flags.hasMaintenanceKey && flags.hasReplacementFuse) || flags.powerRestored) {
      this.completedIds.add('obj_inspect_reception');
      this.completedIds.add('obj_find_key_and_fuse');
      targetIndex = 2;
    }

    if (flags.powerRestored) {
      this.completedIds.add('obj_restore_power');
      targetIndex = 3;
    }

    if (flags.powerRestored && flags.hasLevel2Card) {
      this.completedIds.add('obj_investigate_lab');
      targetIndex = 4;
    }

    if (flags.powerRestored && flags.hasLevel2Card && flags.securityUnlocked) {
      this.completedIds.add('obj_unlock_security');
      targetIndex = 5;
    }

    if (flags.powerRestored && flags.hasLevel2Card && flags.hasMasterCard) {
      this.completedIds.add('obj_unlock_security');
      this.completedIds.add('obj_collect_master_card');
      targetIndex = 6;
    }

    if (flags.exitReady) {
      this.completedIds.add('obj_activate_exit');
      targetIndex = 7;
    }

    if (targetIndex !== this.currentIndex) {
      this.currentIndex = targetIndex;
      this.emitCurrent();
    }

    return this.getCurrentObjective();
  }

  getCurrentObjective(): ObjectiveStep {
    return OBJECTIVE_STEPS[this.currentIndex] ?? OBJECTIVE_STEPS[0];
  }

  getCurrentIndex(): number {
    return this.currentIndex;
  }

  getCompletedObjectives(): string[] {
    return Array.from(this.completedIds);
  }

  emitCurrent(): void {
    const current = this.getCurrentObjective();
    this.events.emit('objective:updated', {
      id: current.id,
      title: current.title,
      description: current.description,
      stepIndex: this.currentIndex
    });
  }

  restoreState(index: number, completed: string[]): void {
    this.currentIndex = Math.max(0, Math.min(index, OBJECTIVE_STEPS.length - 1));
    this.completedIds = new Set(completed);
    this.emitCurrent();
  }

  reset(): void {
    this.currentIndex = 0;
    this.completedIds.clear();
    this.emitCurrent();
  }
}
