import type { World, Vector3, } from "@dimforge/rapier3d";
import {createContext, type Dispatch, memo, type ReactNode, type SetStateAction, use, useEffect, useMemo, useRef, useState} from "react";
const rapierPromise = import('@dimforge/rapier3d');

export type RapierTicker = (world: World) => void;
export type TickerMap = Record<number, RapierTicker>;

export type RapierContextType = {
    rapier: typeof import('@dimforge/rapier3d');
    world: World;
    setTickers: Dispatch<SetStateAction<TickerMap>>;
}

export const RapierContext = createContext<RapierContextType | undefined>(undefined)


export default memo(function Physics(
  {
    timeStep,
    gravity,
    children
  } : {
    timeStep: number,
    gravity: Vector3,
    children?: ReactNode
  }) {
    const rapier = use(rapierPromise);
    const world = useMemo(() => new rapier.World(gravity), [rapier]);
    const ref = useRef<NodeJS.Timeout>(null);
    const [tickers, setTickers] = useState<TickerMap>({});

    useEffect(() => {
        if (ref.current) clearInterval(ref.current);

        ref.current = setInterval(() => {
            Object.values(tickers).forEach(ticker => ticker(world));
            world.step();
        }, timeStep * 1000);

        return () => {
            if (ref.current) clearInterval(ref.current);
        }
    }, [world, tickers, timeStep]);

    return <RapierContext value={{
      rapier,
      world,
      setTickers,
    }}>
      {children}
    </RapierContext>
});