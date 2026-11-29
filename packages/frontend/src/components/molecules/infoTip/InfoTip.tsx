import { useId } from 'react';
import { IconInfoCircle } from '@tabler/icons-react';
import { Icon } from '../../atoms/icon/Icon';
import { Tooltip } from '../../atoms/tooltip/Tooltip';
import './InfoTip.css';

interface InfoTipProps {
  /** What the tip explains, for the button's accessible name. */
  topic: string;
  children: string;
}

export function InfoTip({ topic, children }: InfoTipProps) {
  const descriptionId = useId();

  return (
    <Tooltip content={children} toggleOnClick>
      <button
        type="button"
        className="info-tip"
        aria-label={`About ${topic}`}
        aria-describedby={descriptionId}
      >
        <Icon icon={IconInfoCircle} size={15} />
        <span id={descriptionId} hidden>
          {children}
        </span>
      </button>
    </Tooltip>
  );
}
