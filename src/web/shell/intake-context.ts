import { createContext, useContext } from 'react';

/** Opens the "Receive new submission" dialog from anywhere. */
export const IntakeContext = createContext<() => void>(() => undefined);
export const useOpenIntake = () => useContext(IntakeContext);
