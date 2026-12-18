import { createContext, useContext, type ReactNode } from 'react';

/**
 * Injection de dépendances typée.
 * Chaque feature déclare ses jetons (interfaces de repository) ; seul `app/` fournit les implémentations.
 */
export interface Token<T> {
  readonly key: symbol;
  readonly name: string;
  /** Champ fantôme : porte le type T sans valeur runtime. */
  readonly __type?: T;
}

export function createToken<T>(name: string): Token<T> {
  return { key: Symbol(name), name };
}

export class Container {
  private readonly values = new Map<symbol, unknown>();

  register<T>(token: Token<T>, value: T): this {
    this.values.set(token.key, value);
    return this;
  }

  resolve<T>(token: Token<T>): T {
    if (!this.values.has(token.key)) {
      throw new Error(`Dépendance non enregistrée : ${token.name}`);
    }
    return this.values.get(token.key) as T;
  }
}

const ContainerContext = createContext<Container | null>(null);

export function DependencyProvider({ container, children }: { container: Container; children: ReactNode }) {
  return <ContainerContext.Provider value={container}>{children}</ContainerContext.Provider>;
}

export function useInject<T>(token: Token<T>): T {
  const container = useContext(ContainerContext);
  if (!container) throw new Error('DependencyProvider manquant');
  return container.resolve(token);
}
