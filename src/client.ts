import { Http, type ClientOptions } from './http';
import type {
  CreateProductInput,
  ImageFailure,
  ListProductsParams,
  Product,
  ProductImage,
  ProductList,
  UpdateProductInput,
  Usage,
} from './types';

const seg = encodeURIComponent;

/**
 * Client for the TryOn Virtual public API. Server-side only: the API key is a secret.
 *
 * @example
 * const tryon = new TryOn({ apiKey: process.env.TRYON_API_KEY! });
 */
export class TryOn {
  readonly products;
  readonly images;
  readonly usage;

  constructor(opts: ClientOptions) {
    const http = new Http(opts);

    this.products = {
      list: (params: ListProductsParams = {}): Promise<ProductList> =>
        http.request<ProductList>('GET', '/products', { query: params }),

      get: async (id: string): Promise<Product> =>
        (await http.request<{ product: Product }>('GET', `/products/${seg(id)}`)).product,

      create: async (input: CreateProductInput): Promise<{ product: Product; imagesFailed: ImageFailure[] }> => {
        const res = await http.request<{ product: Product; images_failed?: ImageFailure[] }>('POST', '/products', {
          json: input,
        });
        return { product: res.product, imagesFailed: res.images_failed ?? [] };
      },

      update: async (id: string, input: UpdateProductInput): Promise<Product> =>
        (await http.request<{ product: Product }>('PATCH', `/products/${seg(id)}`, { json: input })).product,

      delete: async (id: string): Promise<void> => {
        await http.request('DELETE', `/products/${seg(id)}`);
      },
    };

    this.images = {
      add: async (productId: string, url: string): Promise<ProductImage> =>
        (await http.request<{ image: ProductImage }>('POST', `/products/${seg(productId)}/images`, { json: { url } }))
          .image,

      upload: async (productId: string, file: Blob, filename = 'image'): Promise<ProductImage> => {
        const form = new FormData();
        form.append('image', file, filename);
        return (await http.request<{ image: ProductImage }>('POST', `/products/${seg(productId)}/images`, { form }))
          .image;
      },

      delete: async (productId: string, imageId: string): Promise<void> => {
        await http.request('DELETE', `/products/${seg(productId)}/images/${seg(imageId)}`);
      },
    };

    this.usage = {
      get: (): Promise<Usage> => http.request<Usage>('GET', '/usage'),
    };
  }
}
