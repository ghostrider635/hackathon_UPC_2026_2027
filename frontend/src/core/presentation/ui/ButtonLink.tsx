import type { ReactNode } from 'react';
import { Link, type LinkProps } from 'react-router-dom';
import { buttonClasses } from './Button';

/** Lien de navigation stylé comme un bouton (évite d'imbriquer <button> dans <a>). */
export function ButtonLink({
  variant,
  size,
  icon,
  children,
  className,
  ...rest
}: LinkProps & {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  icon?: ReactNode;
}) {
  return (
    <Link className={`${buttonClasses(variant, size)} ${className ?? ''}`} {...rest}>
      {icon}
      {children}
    </Link>
  );
}
