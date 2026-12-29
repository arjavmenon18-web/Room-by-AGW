import React from 'react';
import { useMeeting } from '../context/MeetingContext';

interface AgwEmblemProps {
  className?: string;
  alt?: string;
  variant?: 'auto' | 'light' | 'dark';
}

export const AgwEmblem: React.FC<AgwEmblemProps> = ({
  className = 'h-6 w-auto',
  alt = 'Armen GlobalWorks',
  variant = 'auto',
}) => {
  const { atmosphere } = useMeeting();
  const useLight =
    variant === 'light' || (variant === 'auto' && atmosphere === 'obsidian');

  return (
    <img
      src={useLight ? '/agw-emblem-light.png' : '/agw-emblem-dark.png'}
      alt={alt}
      title={alt}
      referrerPolicy="no-referrer"
      className={`object-contain select-none ${className}`}
    />
  );
};
