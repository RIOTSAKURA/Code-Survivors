const levels = ['LOW', 'MEDIUM', 'HIGH'] as const;
const key = 'code-survivors:graphics';

function readLevel(): number {
  try {
    const value = localStorage.getItem(key);
    return levels.findIndex((level) => level === value);
  } catch {
    return -1;
  }
}

const saved = readLevel();
export const graphics = {
  level: saved < 0 ? 1 : saved,
  get label() { return levels[this.level]; },
  cycle() {
    this.level = (this.level + 1) % levels.length;
    try {
      localStorage.setItem(key, this.label);
    } catch {
      return;
    }
  },
};

const shakeKey = 'code-survivors:shake';

function readShake(): boolean {
  try {
    return localStorage.getItem(shakeKey) !== 'off';
  } catch {
    return true;
  }
}

export const motion = {
  shake: readShake(),
  toggle() {
    this.shake = !this.shake;
    try {
      localStorage.setItem(shakeKey, this.shake ? 'on' : 'off');
    } catch {
      return;
    }
  },
};
