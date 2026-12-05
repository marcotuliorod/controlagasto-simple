import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useAutoTheme } from './useAutoTheme';

const mockUseProfile = vi.fn();
vi.mock('./useProfile', () => ({
  useProfile: () => mockUseProfile(),
}));

const mockSetTheme = vi.fn();
vi.mock('next-themes', () => ({
  useTheme: () => ({ setTheme: mockSetTheme }),
}));

describe('useAutoTheme', () => {
  beforeEach(() => {
    mockSetTheme.mockClear();
  });

  it('não faz nada enquanto o perfil não carregou', () => {
    mockUseProfile.mockReturnValue({ data: undefined });
    renderHook(() => useAutoTheme());
    expect(mockSetTheme).not.toHaveBeenCalled();
  });

  it('usa a escolha salva no perfil', () => {
    mockUseProfile.mockReturnValue({ data: { theme_preference: 'dark' } });
    renderHook(() => useAutoTheme());
    expect(mockSetTheme).toHaveBeenCalledWith('dark');
  });

  it('sem escolha, segue o tema do sistema operacional', () => {
    mockUseProfile.mockReturnValue({ data: { theme_preference: null } });
    renderHook(() => useAutoTheme());
    expect(mockSetTheme).toHaveBeenCalledWith('system');
  });
});
