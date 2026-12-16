import { createContext, useContext, useId } from 'react';

const PropRowLabelContext = createContext<string | undefined>(undefined);

export function usePropRowLabel() {
  return useContext(PropRowLabelContext);
}

export function useControlLabel(props: React.AriaAttributes) {
  const labelId = usePropRowLabel();
  return (
    props['aria-labelledby'] ?? (props['aria-label'] ? undefined : labelId)
  );
}

interface PropRowProps {
  children: React.ReactNode;
  className?: string;
}

export function PropRow({ children, className }: PropRowProps) {
  const labelId = useId();
  return (
    <PropRowLabelContext.Provider value={labelId}>
      <div data-re-inspector-prop-row="" className={className}>
        {children}
      </div>
    </PropRowLabelContext.Provider>
  );
}
