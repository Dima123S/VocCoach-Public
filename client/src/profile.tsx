import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { api, isApiNetworkError, setProfileId } from "./api";
import { useAuth } from "./auth";
import type { CefrLevel, Profile } from "./types";

const STORAGE_KEY = "vc_profile_id";

type ProfilePayload = {
  name: string;
  level: CefrLevel;
  avatar?: string;
  nativeLang?: string;
  dailyGoal?: number;
  courseCode?: string;
};

type ProfileContextValue = {
  profiles: Profile[];
  current: Profile | null;
  ready: boolean;
  error: string;
  select: (id: number) => void;
  create: (
    name: string,
    level: CefrLevel,
    avatar?: string,
    courseCode?: string,
    nativeLang?: string,
    dailyGoal?: number,
  ) => Promise<Profile>;
  update: (id: number, payload: ProfilePayload) => Promise<void>;
  remove: (id: number) => Promise<void>;
  startCourse: (code: string) => Promise<void>;
  refresh: () => Promise<void>;
};

const ProfileContext = createContext<ProfileContextValue | null>(null);

function formatProfileError(err: unknown) {
  if (err instanceof Error) {
    if (isApiNetworkError(err) === true || err.message === "NETWORK") {
      return "NETWORK";
    }
    return err.message;
  }
  return "NETWORK";
}

export function ProfileProvider({ children }: { children: ReactNode }) {
  const { user, ready: authReady } = useAuth();
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [currentId, setCurrentId] = useState<number | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");

  async function load(preferredId?: number | null) {
    const list = await api.getProfiles();
    setProfiles(list);
    let storageKey = STORAGE_KEY;
    if (user !== null) {
      storageKey = `${STORAGE_KEY}_${user.id}`;
    }
    let saved: number;
    if (preferredId !== undefined && preferredId !== null) {
      saved = preferredId;
    } else {
      saved = Number(localStorage.getItem(storageKey));
    }
    let next: Profile | null = null;
    const found = list.find((item) => item.id === saved);
    if (found !== undefined) {
      next = found;
    } else if (list.length > 0) {
      next = list[0];
    }
    if (next !== null) {
      setCurrentId(next.id);
      setProfileId(next.id);
      localStorage.setItem(storageKey, String(next.id));
    } else {
      setCurrentId(null);
      setProfileId(null);
    }
    return list;
  }

  let userId: number | null = null;
  if (user !== null) {
    userId = user.id;
  }

  useEffect(() => {
    if (authReady === false) {
      return;
    }
    if (user === null) {
      setProfiles([]);
      setCurrentId(null);
      setProfileId(null);
      setError("");
      setReady(true);
      return;
    }

    setReady(false);
    load()
      .then(() => setError(""))
      .catch((err: Error) => setError(formatProfileError(err)))
      .finally(() => setReady(true));
  }, [authReady, userId]);

  const value = useMemo<ProfileContextValue>(() => {
    const foundCurrent = profiles.find((item) => item.id === currentId);
    let current: Profile | null = null;
    if (foundCurrent !== undefined) {
      current = foundCurrent;
    }
    let isReady = false;
    if (ready === true && authReady === true) {
      isReady = true;
    }

    return {
      profiles,
      current,
      ready: isReady,
      error,
      select(id: number) {
        const match = profiles.find((item) => item.id === id);
        if (match === undefined || user === null) {
          return;
        }
        setCurrentId(id);
        setProfileId(id);
        localStorage.setItem(`${STORAGE_KEY}_${user.id}`, String(id));
      },
      async create(name: string, level: CefrLevel, avatar = "", courseCode = "en", nativeLang = "ru", dailyGoal = 10) {
        const created = await api.createProfile({ name, level, avatar, courseCode, nativeLang, dailyGoal });
        await load(created.id);
        return created;
      },
      async update(id: number, payload: ProfilePayload) {
        await api.updateProfile(id, payload);
        await load(currentId);
      },
      async remove(id: number) {
        await api.deleteProfile(id);
        const fallbackProfile = profiles.find((item) => item.id !== id);
        let fallback: number | null = null;
        if (fallbackProfile !== undefined) {
          fallback = fallbackProfile.id;
        }
        await load(fallback);
      },
      async startCourse(code: string) {
        await api.startCourse(code);
        await load(currentId);
      },
      async refresh() {
        try {
          await load(currentId);
          setError("");
        } catch (err) {
          setError(formatProfileError(err));
        }
      },
    };
  }, [profiles, currentId, ready, authReady, error, user]);

  return <ProfileContext.Provider value={value}>{children}</ProfileContext.Provider>;
}

export function useProfile() {
  const value = useContext(ProfileContext);
  if (value === null) {
    throw new Error("useProfile must be used within ProfileProvider");
  }
  return value;
}
