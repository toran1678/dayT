import Image from "next/image";

interface PetStageIconProps {
  characterType?: string | null;
  className?: string;
  variant?: "badge" | "character";
}

function CompanionBadgeSvg({ className }: { className: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={className}
    >
      <path
        d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"
        fill="currentColor"
        fillOpacity="0.16"
      />
    </svg>
  );
}

const PET_ASSET_MAP: Record<string, { src: string; alt: string }> = {
  CHICK: {
    src: "/pets/chick.jpg",
    alt: "DayT 레벨 1 커플 펫 아기 삐약이",
  },
  LOVEBIRD: {
    src: "/pets/lovebird.jpg",
    alt: "DayT 레벨 2 커플 펫 설렘 앵무",
  },
  SWAN: {
    src: "/pets/swan.jpg",
    alt: "DayT 레벨 3 커플 펫 로맨틱 백조",
  },
  PHOENIX: {
    src: "/pets/phoenix.jpg",
    alt: "DayT 레벨 4 커플 펫 전설의 불사조",
  },
};

export function PetStageIcon({
  characterType,
  className = "h-24 w-24",
  variant = "character",
}: PetStageIconProps) {
  if (variant === "badge") {
    return <CompanionBadgeSvg className={className} />;
  }

  const asset = PET_ASSET_MAP[characterType ?? "CHICK"] ?? PET_ASSET_MAP.CHICK;

  return (
    <div className={`relative overflow-hidden rounded-xl bg-[#FFF7ED] ${className}`}>
      <Image
        src={asset.src}
        alt={asset.alt}
        fill
        sizes="192px"
        priority
        className="object-cover"
      />
    </div>
  );
}
