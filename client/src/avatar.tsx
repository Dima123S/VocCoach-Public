import { useEffect, useState, type MouseEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useT } from "./i18n";
import type { Profile } from "./types";

export function Avatar({
  profile,
  size = 32,
  preview = true,
}: {
  profile: Pick<Profile, "name" | "avatar">;
  size?: number;
  preview?: boolean;
}) {
  const { t } = useT();
  const [open, setOpen] = useState(false);

  let faceContent: ReactNode;
  if (profile.avatar !== "") {
    faceContent = <img src={profile.avatar} alt="" />;
  } else {
    faceContent = profile.name.slice(0, 1).toUpperCase();
  }

  const face = (
    <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.4 }} aria-hidden="true">
      {faceContent}
    </span>
  );

  if (preview === false) {
    return face;
  }

  function openPreview(event: MouseEvent) {
    event.preventDefault();
    event.stopPropagation();
    setOpen(true);
  }

  let lightbox: ReactNode = null;
  if (open === true) {
    lightbox = createPortal(
      <AvatarLightbox profile={profile} onClose={() => setOpen(false)} />,
      document.body,
    );
  }

  return (
    <>
      <button
        type="button"
        className="avatar-btn"
        onMouseDown={(event) => event.stopPropagation()}
        onClick={openPreview}
        aria-label={t("profiles.viewPhoto", { name: profile.name })}
      >
        {face}
      </button>
      {lightbox}
    </>
  );
}

function AvatarLightbox({
  profile,
  onClose,
}: {
  profile: Pick<Profile, "name" | "avatar">;
  onClose: () => void;
}) {
  const { t } = useT();

  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  let faceContent: ReactNode;
  if (profile.avatar !== "") {
    faceContent = <img src={profile.avatar} alt="" />;
  } else {
    faceContent = profile.name.slice(0, 1).toUpperCase();
  }

  return (
    <button type="button" className="avatar-lightbox" onClick={onClose} aria-label={t("common.close")}>
      <span className="avatar-lightbox-card">
        <span className="avatar avatar-lightbox-face" aria-hidden="true">
          {faceContent}
        </span>
        <span className="avatar-lightbox-name">{profile.name}</span>
      </span>
    </button>
  );
}

export function readAvatarFile(file: File) {
  return new Promise<string>((resolve, reject) => {
    if (file.type.startsWith("image/") === false) {
      reject(new Error("Choose an image file"));
      return;
    }

    const image = new Image();
    const url = URL.createObjectURL(file);
    image.onload = () => {
      const size = 512;
      const canvas = document.createElement("canvas");
      canvas.width = size;
      canvas.height = size;
      const context = canvas.getContext("2d");
      if (context === null) {
        URL.revokeObjectURL(url);
        reject(new Error("Could not read image"));
        return;
      }
      const side = Math.min(image.width, image.height);
      const sx = (image.width - side) / 2;
      const sy = (image.height - side) / 2;
      context.drawImage(image, sx, sy, side, side, 0, 0, size, size);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL("image/jpeg", 0.86));
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Use a JPEG or PNG photo"));
    };
    image.src = url;
  });
}
