const mockStore: Record<string, string> = {};

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async (key: string) => mockStore[key] ?? null),
  setItem: jest.fn(async (key: string, value: string) => {mockStore[key] = value;}),
}));
jest.mock('../src/services/SecureStorage', () => ({
  getItem: jest.fn(async (key: string) => mockStore[`secure.${key}`] ?? null),
  setItem: jest.fn(async (key: string, value: string) => {mockStore[`secure.${key}`] = value;}),
  removeItem: jest.fn(async (key: string) => {delete mockStore[`secure.${key}`];}),
}));

import AppLockService from '../src/services/AppLockService';

describe('verrouillage de l\'application', () => {
  beforeEach(async () => {
    await AppLockService.disable();
    await AppLockService.enable('123456');
    AppLockService.unlock();
  });

  it('accepte le bon code et refuse les autres sans stocker le code en clair', async () => {
    expect(await AppLockService.verifyPin('000000')).toBe(false);
    expect(await AppLockService.verifyPin('123456')).toBe(true);
    expect(mockStore['secure.app_lock_pin']).not.toContain('123456');
  });

  it('impose une attente après 5 échecs, même avec le bon code', async () => {
    for (let i = 0; i < 5; i++) await AppLockService.verifyPin('000000');
    expect(await AppLockService.getLockoutSeconds()).toBeGreaterThan(0);
    expect(await AppLockService.verifyPin('123456')).toBe(false);
  });

  it('se verrouille au retour au premier plan seulement après le délai choisi', async () => {
    const now = jest.spyOn(Date, 'now');
    now.mockReturnValue(1_000_000);
    await AppLockService.handleAppState('background');
    now.mockReturnValue(1_010_000);
    await AppLockService.handleAppState('active');
    expect(AppLockService.isLocked()).toBe(false);

    now.mockReturnValue(2_000_000);
    await AppLockService.handleAppState('background');
    now.mockReturnValue(2_040_000);
    await AppLockService.handleAppState('active');
    expect(AppLockService.isLocked()).toBe(true);
    now.mockRestore();
  });
});
