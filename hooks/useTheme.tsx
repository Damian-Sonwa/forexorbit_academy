/**
 * Theme Hook
 * Manages dark/light mode toggle
 */

import { createContext, useContext, useState, useEffect, ReactNode } from 'react';

interface ThemeContextType {
  isDark: boolean;
  toggleTheme: () => void;
}

// Light (warm ivory and carrot orange) is the default. A saved "dark" choice still wins.
const defaultThemeContext: ThemeContextType = {
  isDark: false,
  toggleTheme: () => {},
};

const ThemeContext = createContext<ThemeContextType>(defaultThemeContext);

function applyTheme(isDark: boolean) {
  const root = document.documentElement;
  root.classList.toggle('dark', isDark);
  const themeColor = document.querySelector('meta[name="theme-color"]');
  if (themeColor) themeColor.setAttribute('content', isDark ? '#141517' : '#F6F1E8');
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [isDark, setIsDark] = useState(false);

  useEffect(() => {
    // Same rule as the _document script that runs before paint: light unless "dark" is saved.
    const readSaved = () => {
      try {
        return localStorage.getItem('theme') === 'dark';
      } catch {
        return document.documentElement.classList.contains('dark');
      }
    };
    const sync = () => {
      const shouldBeDark = readSaved();
      setIsDark(shouldBeDark);
      applyTheme(shouldBeDark);
    };
    sync();
    // A choice made in another tab applies here too.
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === 'theme') sync();
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const toggleTheme = () => {
    if (typeof window === 'undefined') return;
    
    setIsDark((prev) => {
      const newTheme = !prev;
      
      // Update DOM immediately
      applyTheme(newTheme);
      try {
        localStorage.setItem('theme', newTheme ? 'dark' : 'light');
      } catch {
        /* storage disabled: the choice lasts for this page view */
      }
      
      return newTheme;
    });
  };

  // Always provide context, even during SSR (use default values)
  // This prevents the "useTheme must be used within a ThemeProvider" error
  return (
    <ThemeContext.Provider value={{ isDark, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const context = useContext(ThemeContext);
  // Context always has a value (defaultThemeContext), so no need to check for undefined
  return context;
}

