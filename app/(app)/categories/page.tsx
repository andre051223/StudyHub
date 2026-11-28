import { redirect } from 'next/navigation';

/**
 * Las categorías viven ahora en Configuración. Esta ruta se conserva solo para
 * no romper enlaces y marcadores guardados: redirige a su sección.
 *
 * Se hace con `redirect()` y no con `redirects` de next.config.ts para que la
 * ruta siga bajo el layout de (app) —que comprueba la sesión antes— y porque
 * el ancla (#categorias) viaja tal cual en la navegación del cliente.
 */
export default function CategoriesPage() {
  redirect('/configuracion#categorias');
}
