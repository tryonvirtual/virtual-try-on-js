import type { components, paths } from './generated/schema';

type Schemas = components['schemas'];
type Json<T> = T extends { content: { 'application/json': infer B } } ? B : never;

/** A product image. The API always returns every field. */
export type ProductImage = Required<Schemas['ProductImage']>;

/** A product as the API returns it (every field present; nullable ones may be null). */
export type Product = Omit<Required<Schemas['Product']>, 'images'> & { images: ProductImage[] };

export type Category = Schemas['Category'];
export type SubType = Schemas['SubType'];

export type ListProductsParams = NonNullable<paths['/products']['get']['parameters']['query']>;
export type CreateProductInput = Json<NonNullable<paths['/products']['post']['requestBody']>>;
export type UpdateProductInput = Json<NonNullable<paths['/products/{product_id}']['patch']['requestBody']>>;

/** An image URL that could not be imported, with the reason (`unreachable_url`, `not_an_image`, `too_large`...). */
export type ImageFailure = { url: string; code: string; message: string };

export interface ProductList {
  products: Product[];
  total: number;
  page: number;
  limit: number;
}

export type Usage = Json<paths['/usage']['get']['responses'][200]>;
