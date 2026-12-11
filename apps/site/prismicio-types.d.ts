import type * as prismic from "@prismicio/client";

type Simplify<T> = { [KeyType in keyof T]: T[KeyType] };


type PickContentRelationshipFieldData<
	TRelationship extends prismic.CustomTypeModelFetchCustomTypeLevel1 | prismic.CustomTypeModelFetchCustomTypeLevel2 | prismic.CustomTypeModelFetchGroupLevel1 | prismic.CustomTypeModelFetchGroupLevel2,
	TData extends Record<string, prismic.AnyRegularField | prismic.GroupField | prismic.NestedGroupField | prismic.SliceZone>,
	TLang extends string
> = |
	// Content relationship fields
	{
		[TSubRelationship in Extract<
			TRelationship["fields"][number], prismic.CustomTypeModelFetchContentRelationshipLevel1
		> as TSubRelationship["id"]]:
			ContentRelationshipFieldWithData<TSubRelationship["customtypes"], TLang>;
	} &
	// Group
	{
		[TGroup in Extract<
			TRelationship["fields"][number], prismic.CustomTypeModelFetchGroupLevel1 | prismic.CustomTypeModelFetchGroupLevel2
		> as TGroup["id"]]:
			TData[TGroup["id"]] extends prismic.GroupField<infer TGroupData>
				? prismic.GroupField<PickContentRelationshipFieldData<TGroup, TGroupData, TLang>>
				: never
	} &
	// Other fields
	{
		[TFieldKey in Extract<TRelationship["fields"][number], string>]:
			TFieldKey extends keyof TData ? TData[TFieldKey] : never;
	};

type ContentRelationshipFieldWithData<
	TCustomType extends readonly (prismic.CustomTypeModelFetchCustomTypeLevel1 | string)[] | readonly (prismic.CustomTypeModelFetchCustomTypeLevel2 | string)[],
	TLang extends string = string
> = {
	[ID in Exclude<TCustomType[number], string>["id"]]:
		prismic.ContentRelationshipField<
			ID,
			TLang,
			PickContentRelationshipFieldData<
				Extract<TCustomType[number], { id: ID }>,
				Extract<prismic.Content.AllDocumentTypes, { type: ID }>["data"],
				TLang
			>
		>
}[Exclude<TCustomType[number], string>["id"]];

/**
 * Content for CTA Block documents
 */
interface CtaBlockDocumentData {
	/**
	 * Title field in *CTA Block*
	 *
	 * - **Field Type**: Text
	 * - **Placeholder**: *None*
	 * - **API ID Path**: cta_block.title
	 * - **Tab**: Main
	 * - **Documentation**: https://prismic.io/docs/fields/text
	 */
	title: prismic.KeyTextField;
	
	/**
	 * Text field in *CTA Block*
	 *
	 * - **Field Type**: Rich Text
	 * - **Placeholder**: *None*
	 * - **API ID Path**: cta_block.text
	 * - **Tab**: Main
	 * - **Documentation**: https://prismic.io/docs/fields/rich-text
	 */
	text: prismic.RichTextField;
	
	/**
	 * Button field in *CTA Block*
	 *
	 * - **Field Type**: Link
	 * - **Placeholder**: *None*
	 * - **API ID Path**: cta_block.button
	 * - **Tab**: Main
	 * - **Documentation**: https://prismic.io/docs/fields/link
	 */
	button: prismic.LinkField<string, string, unknown, prismic.FieldState, never>;
}

/**
 * CTA Block document from Prismic
 *
 * - **API ID**: `cta_block`
 * - **Repeatable**: `true`
 * - **Documentation**: https://prismic.io/docs/content-modeling
 *
 * @typeParam Lang - Language API ID of the document.
 */
export type CtaBlockDocument<Lang extends string = string> = prismic.PrismicDocumentWithUID<Simplify<CtaBlockDocumentData>, "cta_block", Lang>;

type HomepageDocumentDataSlicesSlice = HeroSlice | ResourceLinksSlice | CardGridSlice | NavBarSlice | MixedCardsSlice | RevealBannerSlice | SplitFeatureSlice | CallToActionSlice

/**
 * Content for Homepage documents
 */
interface HomepageDocumentData {
	/**
	 * Slice Zone field in *Homepage*
	 *
	 * - **Field Type**: Slice Zone
	 * - **Placeholder**: *None*
	 * - **API ID Path**: homepage.slices[]
	 * - **Tab**: Main
	 * - **Documentation**: https://prismic.io/docs/slices
	 */
	slices: prismic.SliceZone<HomepageDocumentDataSlicesSlice>;/**
	 * Meta Title field in *Homepage*
	 *
	 * - **Field Type**: Text
	 * - **Placeholder**: A title of the page used for social media and search engines
	 * - **API ID Path**: homepage.meta_title
	 * - **Tab**: SEO & Metadata
	 * - **Documentation**: https://prismic.io/docs/fields/text
	 */
	meta_title: prismic.KeyTextField;
	
	/**
	 * Meta Description field in *Homepage*
	 *
	 * - **Field Type**: Text
	 * - **Placeholder**: A brief summary of the page
	 * - **API ID Path**: homepage.meta_description
	 * - **Tab**: SEO & Metadata
	 * - **Documentation**: https://prismic.io/docs/fields/text
	 */
	meta_description: prismic.KeyTextField;/**
	 * Copyright Text field in *Homepage*
	 *
	 * - **Field Type**: Text
	 * - **Placeholder**: *None*
	 * - **API ID Path**: homepage.footer_copyright_text
	 * - **Tab**: Footer
	 * - **Documentation**: https://prismic.io/docs/fields/text
	 */
	footer_copyright_text: prismic.KeyTextField;
	
	/**
	 * Cookies Link field in *Homepage*
	 *
	 * - **Field Type**: Link
	 * - **Placeholder**: *None*
	 * - **API ID Path**: homepage.footer_cookies_link
	 * - **Tab**: Footer
	 * - **Documentation**: https://prismic.io/docs/fields/link
	 */
	footer_cookies_link: prismic.LinkField<string, string, unknown, prismic.FieldState, never>;
	
	/**
	 * Social Links field in *Homepage*
	 *
	 * - **Field Type**: Link
	 * - **Placeholder**: *None*
	 * - **API ID Path**: homepage.footer_social_links
	 * - **Tab**: Footer
	 * - **Documentation**: https://prismic.io/docs/fields/link
	 */
	footer_social_links: prismic.Repeatable<prismic.LinkField<string, string, unknown, prismic.FieldState, "X" | "YouTube" | "GitHub" | "LinkedIn">>;
}

/**
 * Homepage document from Prismic
 *
 * - **API ID**: `homepage`
 * - **Repeatable**: `false`
 * - **Documentation**: https://prismic.io/docs/content-modeling
 *
 * @typeParam Lang - Language API ID of the document.
 */
export type HomepageDocument<Lang extends string = string> = prismic.PrismicDocumentWithoutUID<Simplify<HomepageDocumentData>, "homepage", Lang>;

type PageDocumentDataSlicesSlice = NavBarSlice | HeroSlice | MixedCardsSlice | CardGridSlice | RevealBannerSlice | SplitFeatureSlice | CallToActionSlice | ResourceLinksSlice | PromoBarSlice

/**
 * Content for Page documents
 */
interface PageDocumentData {
	/**
	 * Slice Zone field in *Page*
	 *
	 * - **Field Type**: Slice Zone
	 * - **Placeholder**: *None*
	 * - **API ID Path**: page.slices[]
	 * - **Tab**: Main
	 * - **Documentation**: https://prismic.io/docs/slices
	 */
	slices: prismic.SliceZone<PageDocumentDataSlicesSlice>;/**
	 * Meta Title field in *Page*
	 *
	 * - **Field Type**: Text
	 * - **Placeholder**: A title of the page used for social media and search engines
	 * - **API ID Path**: page.meta_title
	 * - **Tab**: SEO & Metadata
	 * - **Documentation**: https://prismic.io/docs/fields/text
	 */
	meta_title: prismic.KeyTextField;
	
	/**
	 * Meta Description field in *Page*
	 *
	 * - **Field Type**: Text
	 * - **Placeholder**: A brief summary of the page
	 * - **API ID Path**: page.meta_description
	 * - **Tab**: SEO & Metadata
	 * - **Documentation**: https://prismic.io/docs/fields/text
	 */
	meta_description: prismic.KeyTextField;
	
	/**
	 * Meta Image field in *Page*
	 *
	 * - **Field Type**: Image
	 * - **Placeholder**: *None*
	 * - **API ID Path**: page.meta_image
	 * - **Tab**: SEO & Metadata
	 * - **Documentation**: https://prismic.io/docs/fields/image
	 */
	meta_image: prismic.ImageField<never>;
}

/**
 * Page document from Prismic
 *
 * - **API ID**: `page`
 * - **Repeatable**: `true`
 * - **Documentation**: https://prismic.io/docs/content-modeling
 *
 * @typeParam Lang - Language API ID of the document.
 */
export type PageDocument<Lang extends string = string> = prismic.PrismicDocumentWithUID<Simplify<PageDocumentData>, "page", Lang>;

export type AllDocumentTypes = CtaBlockDocument | HomepageDocument | PageDocument;

/**
 * Primary content in *Call To Action → Default → Primary*
 */
export interface CallToActionSliceDefaultPrimary {
	/**
	 * Title field in *Call To Action → Default → Primary*
	 *
	 * - **Field Type**: Text
	 * - **Placeholder**: *None*
	 * - **API ID Path**: call_to_action.default.primary.title
	 * - **Documentation**: https://prismic.io/docs/fields/text
	 */
	title: prismic.KeyTextField;
	
	/**
	 * Text field in *Call To Action → Default → Primary*
	 *
	 * - **Field Type**: Rich Text
	 * - **Placeholder**: *None*
	 * - **API ID Path**: call_to_action.default.primary.text
	 * - **Documentation**: https://prismic.io/docs/fields/rich-text
	 */
	text: prismic.RichTextField;
	
	/**
	 * Button field in *Call To Action → Default → Primary*
	 *
	 * - **Field Type**: Link
	 * - **Placeholder**: *None*
	 * - **API ID Path**: call_to_action.default.primary.button
	 * - **Documentation**: https://prismic.io/docs/fields/link
	 */
	button: prismic.LinkField<string, string, unknown, prismic.FieldState, never>;
}

/**
 * Default variation for Call To Action Slice
 *
 * - **API ID**: `default`
 * - **Description**: Default
 * - **Documentation**: https://prismic.io/docs/slices
 */
export type CallToActionSliceDefault = prismic.SharedSliceVariation<"default", Simplify<CallToActionSliceDefaultPrimary>, never>;

/**
 * Primary content in *Call To Action → Shared → Primary*
 */
export interface CallToActionSliceSharedPrimary {
	/**
	 * CTA block field in *Call To Action → Shared → Primary*
	 *
	 * - **Field Type**: Content Relationship
	 * - **Placeholder**: *None*
	 * - **API ID Path**: call_to_action.shared.primary.block
	 * - **Documentation**: https://prismic.io/docs/fields/content-relationship
	 */
	block: ContentRelationshipFieldWithData<[{"fields":["title","text","button"],"id":"cta_block"}]>;
}

/**
 * Shared variation for Call To Action Slice
 *
 * - **API ID**: `shared`
 * - **Description**: Shared
 * - **Documentation**: https://prismic.io/docs/slices
 */
export type CallToActionSliceShared = prismic.SharedSliceVariation<"shared", Simplify<CallToActionSliceSharedPrimary>, never>;

/**
 * Slice variation for *Call To Action*
 */
type CallToActionSliceVariation = CallToActionSliceDefault | CallToActionSliceShared

/**
 * Call To Action Shared Slice
 *
 * - **API ID**: `call_to_action`
 * - **Description**: *None*
 * - **Documentation**: https://prismic.io/docs/slices
 */
export type CallToActionSlice = prismic.SharedSlice<"call_to_action", CallToActionSliceVariation>;

/**
 * Item in *Card Grid → Default → Primary → Cards*
 */
export interface CardGridSliceDefaultPrimaryCardsItem {
	/**
	 * Title field in *Card Grid → Default → Primary → Cards*
	 *
	 * - **Field Type**: Text
	 * - **Placeholder**: *None*
	 * - **API ID Path**: card_grid.default.primary.cards[].title
	 * - **Documentation**: https://prismic.io/docs/fields/text
	 */
	title: prismic.KeyTextField;
	
	/**
	 * Description field in *Card Grid → Default → Primary → Cards*
	 *
	 * - **Field Type**: Rich Text
	 * - **Placeholder**: *None*
	 * - **API ID Path**: card_grid.default.primary.cards[].description
	 * - **Documentation**: https://prismic.io/docs/fields/rich-text
	 */
	description: prismic.RichTextField;
	
	/**
	 * Image field in *Card Grid → Default → Primary → Cards*
	 *
	 * - **Field Type**: Image
	 * - **Placeholder**: *None*
	 * - **API ID Path**: card_grid.default.primary.cards[].image
	 * - **Documentation**: https://prismic.io/docs/fields/image
	 */
	image: prismic.ImageField<never>;
}

/**
 * Primary content in *Card Grid → Default → Primary*
 */
export interface CardGridSliceDefaultPrimary {
	/**
	 * Cards field in *Card Grid → Default → Primary*
	 *
	 * - **Field Type**: Group
	 * - **Placeholder**: *None*
	 * - **API ID Path**: card_grid.default.primary.cards[]
	 * - **Documentation**: https://prismic.io/docs/fields/repeatable-group
	 */
	cards: prismic.GroupField<Simplify<CardGridSliceDefaultPrimaryCardsItem>>;
}

/**
 * Default variation for Card Grid Slice
 *
 * - **API ID**: `default`
 * - **Description**: Default
 * - **Documentation**: https://prismic.io/docs/slices
 */
export type CardGridSliceDefault = prismic.SharedSliceVariation<"default", Simplify<CardGridSliceDefaultPrimary>, never>;

/**
 * Slice variation for *Card Grid*
 */
type CardGridSliceVariation = CardGridSliceDefault

/**
 * Card Grid Shared Slice
 *
 * - **API ID**: `card_grid`
 * - **Description**: *None*
 * - **Documentation**: https://prismic.io/docs/slices
 */
export type CardGridSlice = prismic.SharedSlice<"card_grid", CardGridSliceVariation>;

/**
 * Primary content in *Hero → Default → Primary*
 */
export interface HeroSliceDefaultPrimary {
	/**
	 * Headline field in *Hero → Default → Primary*
	 *
	 * - **Field Type**: Rich Text
	 * - **Placeholder**: *None*
	 * - **API ID Path**: hero.default.primary.headline
	 * - **Documentation**: https://prismic.io/docs/fields/rich-text
	 */
	headline: prismic.RichTextField;
	
	/**
	 * Description field in *Hero → Default → Primary*
	 *
	 * - **Field Type**: Rich Text
	 * - **Placeholder**: *None*
	 * - **API ID Path**: hero.default.primary.description
	 * - **Documentation**: https://prismic.io/docs/fields/rich-text
	 */
	description: prismic.RichTextField;
	
	/**
	 * Background Image field in *Hero → Default → Primary*
	 *
	 * - **Field Type**: Image
	 * - **Placeholder**: *None*
	 * - **API ID Path**: hero.default.primary.background_image
	 * - **Documentation**: https://prismic.io/docs/fields/image
	 */
	background_image: prismic.ImageField<never>;
	
	/**
	 * Interface Image field in *Hero → Default → Primary*
	 *
	 * - **Field Type**: Image
	 * - **Placeholder**: *None*
	 * - **API ID Path**: hero.default.primary.interface_image
	 * - **Documentation**: https://prismic.io/docs/fields/image
	 */
	interface_image: prismic.ImageField<never>;
	
	/**
	 * Logo field in *Hero → Default → Primary*
	 *
	 * - **Field Type**: Image
	 * - **Placeholder**: *None*
	 * - **API ID Path**: hero.default.primary.logo
	 * - **Documentation**: https://prismic.io/docs/fields/image
	 */
	logo: prismic.ImageField<never>;
}

/**
 * Default variation for Hero Slice
 *
 * - **API ID**: `default`
 * - **Description**: Default variation
 * - **Documentation**: https://prismic.io/docs/slices
 */
export type HeroSliceDefault = prismic.SharedSliceVariation<"default", Simplify<HeroSliceDefaultPrimary>, never>;

/**
 * Slice variation for *Hero*
 */
type HeroSliceVariation = HeroSliceDefault

/**
 * Hero Shared Slice
 *
 * - **API ID**: `hero`
 * - **Description**: Hero section with text, image, and buttons
 * - **Documentation**: https://prismic.io/docs/slices
 */
export type HeroSlice = prismic.SharedSlice<"hero", HeroSliceVariation>;

/**
 * Item in *Mixed Cards → Default → Primary → Items*
 */
export interface MixedCardsSliceDefaultPrimaryItemsItem {
	/**
	 * Kind field in *Mixed Cards → Default → Primary → Items*
	 *
	 * - **Field Type**: Select
	 * - **Placeholder**: *None*
	 * - **Default Value**: Quote
	 * - **API ID Path**: mixed_cards.default.primary.items[].kind
	 * - **Documentation**: https://prismic.io/docs/fields/select
	 */
	kind: prismic.SelectField<"Quote" | "Stat" | "Image", "filled">;
	
	/**
	 * Quote text field in *Mixed Cards → Default → Primary → Items*
	 *
	 * - **Field Type**: Text
	 * - **Placeholder**: *None*
	 * - **API ID Path**: mixed_cards.default.primary.items[].quote_text
	 * - **Documentation**: https://prismic.io/docs/fields/text
	 */
	quote_text: prismic.KeyTextField;
	
	/**
	 * Quote author field in *Mixed Cards → Default → Primary → Items*
	 *
	 * - **Field Type**: Text
	 * - **Placeholder**: *None*
	 * - **API ID Path**: mixed_cards.default.primary.items[].quote_author
	 * - **Documentation**: https://prismic.io/docs/fields/text
	 */
	quote_author: prismic.KeyTextField;
	
	/**
	 * Stat value field in *Mixed Cards → Default → Primary → Items*
	 *
	 * - **Field Type**: Text
	 * - **Placeholder**: *None*
	 * - **API ID Path**: mixed_cards.default.primary.items[].stat_value
	 * - **Documentation**: https://prismic.io/docs/fields/text
	 */
	stat_value: prismic.KeyTextField;
	
	/**
	 * Stat label field in *Mixed Cards → Default → Primary → Items*
	 *
	 * - **Field Type**: Text
	 * - **Placeholder**: *None*
	 * - **API ID Path**: mixed_cards.default.primary.items[].stat_label
	 * - **Documentation**: https://prismic.io/docs/fields/text
	 */
	stat_label: prismic.KeyTextField;
	
	/**
	 * Image field in *Mixed Cards → Default → Primary → Items*
	 *
	 * - **Field Type**: Image
	 * - **Placeholder**: *None*
	 * - **API ID Path**: mixed_cards.default.primary.items[].image
	 * - **Documentation**: https://prismic.io/docs/fields/image
	 */
	image: prismic.ImageField<never>;
}

/**
 * Primary content in *Mixed Cards → Default → Primary*
 */
export interface MixedCardsSliceDefaultPrimary {
	/**
	 * Heading field in *Mixed Cards → Default → Primary*
	 *
	 * - **Field Type**: Rich Text
	 * - **Placeholder**: *None*
	 * - **API ID Path**: mixed_cards.default.primary.heading
	 * - **Documentation**: https://prismic.io/docs/fields/rich-text
	 */
	heading: prismic.RichTextField;
	
	/**
	 * Items field in *Mixed Cards → Default → Primary*
	 *
	 * - **Field Type**: Group
	 * - **Placeholder**: *None*
	 * - **API ID Path**: mixed_cards.default.primary.items[]
	 * - **Documentation**: https://prismic.io/docs/fields/repeatable-group
	 */
	items: prismic.GroupField<Simplify<MixedCardsSliceDefaultPrimaryItemsItem>>;
}

/**
 * Default variation for Mixed Cards Slice
 *
 * - **API ID**: `default`
 * - **Description**: Default
 * - **Documentation**: https://prismic.io/docs/slices
 */
export type MixedCardsSliceDefault = prismic.SharedSliceVariation<"default", Simplify<MixedCardsSliceDefaultPrimary>, never>;

/**
 * Slice variation for *Mixed Cards*
 */
type MixedCardsSliceVariation = MixedCardsSliceDefault

/**
 * Mixed Cards Shared Slice
 *
 * - **API ID**: `mixed_cards`
 * - **Description**: *None*
 * - **Documentation**: https://prismic.io/docs/slices
 */
export type MixedCardsSlice = prismic.SharedSlice<"mixed_cards", MixedCardsSliceVariation>;

/**
 * Item in *Nav Bar → Default → Primary → Links*
 */
export interface NavBarSliceDefaultPrimaryLinksItem {
	/**
	 * Link field in *Nav Bar → Default → Primary → Links*
	 *
	 * - **Field Type**: Link
	 * - **Placeholder**: *None*
	 * - **API ID Path**: nav_bar.default.primary.links[].link
	 * - **Documentation**: https://prismic.io/docs/fields/link
	 */
	link: prismic.LinkField<string, string, unknown, prismic.FieldState, never>;
}

/**
 * Item in *Nav Bar → Sticky → Primary → Links*
 */
export interface NavBarSliceStickyPrimaryLinksItem {
	/**
	 * Link field in *Nav Bar → Sticky → Primary → Links*
	 *
	 * - **Field Type**: Link
	 * - **Placeholder**: *None*
	 * - **API ID Path**: nav_bar.sticky.primary.links[].link
	 * - **Documentation**: https://prismic.io/docs/fields/link
	 */
	link: prismic.LinkField<string, string, unknown, prismic.FieldState, never>;
}

/**
 * Primary content in *Nav Bar → Default → Primary*
 */
export interface NavBarSliceDefaultPrimary {
	/**
	 * Brand field in *Nav Bar → Default → Primary*
	 *
	 * - **Field Type**: Text
	 * - **Placeholder**: *None*
	 * - **API ID Path**: nav_bar.default.primary.brand
	 * - **Documentation**: https://prismic.io/docs/fields/text
	 */
	brand: prismic.KeyTextField;
	
	/**
	 * Links field in *Nav Bar → Default → Primary*
	 *
	 * - **Field Type**: Group
	 * - **Placeholder**: *None*
	 * - **API ID Path**: nav_bar.default.primary.links[]
	 * - **Documentation**: https://prismic.io/docs/fields/repeatable-group
	 */
	links: prismic.GroupField<Simplify<NavBarSliceDefaultPrimaryLinksItem>>;
}

/**
 * Default variation for Nav Bar Slice
 *
 * - **API ID**: `default`
 * - **Description**: Default
 * - **Documentation**: https://prismic.io/docs/slices
 */
export type NavBarSliceDefault = prismic.SharedSliceVariation<"default", Simplify<NavBarSliceDefaultPrimary>, never>;

/**
 * Primary content in *Nav Bar → Sticky → Primary*
 */
export interface NavBarSliceStickyPrimary {
	/**
	 * Brand field in *Nav Bar → Sticky → Primary*
	 *
	 * - **Field Type**: Text
	 * - **Placeholder**: *None*
	 * - **API ID Path**: nav_bar.sticky.primary.brand
	 * - **Documentation**: https://prismic.io/docs/fields/text
	 */
	brand: prismic.KeyTextField;
	
	/**
	 * Links field in *Nav Bar → Sticky → Primary*
	 *
	 * - **Field Type**: Group
	 * - **Placeholder**: *None*
	 * - **API ID Path**: nav_bar.sticky.primary.links[]
	 * - **Documentation**: https://prismic.io/docs/fields/repeatable-group
	 */
	links: prismic.GroupField<Simplify<NavBarSliceStickyPrimaryLinksItem>>;
}

/**
 * Sticky variation for Nav Bar Slice
 *
 * - **API ID**: `sticky`
 * - **Description**: Sticky
 * - **Documentation**: https://prismic.io/docs/slices
 */
export type NavBarSliceSticky = prismic.SharedSliceVariation<"sticky", Simplify<NavBarSliceStickyPrimary>, never>;

/**
 * Slice variation for *Nav Bar*
 */
type NavBarSliceVariation = NavBarSliceDefault | NavBarSliceSticky

/**
 * Nav Bar Shared Slice
 *
 * - **API ID**: `nav_bar`
 * - **Description**: *None*
 * - **Documentation**: https://prismic.io/docs/slices
 */
export type NavBarSlice = prismic.SharedSlice<"nav_bar", NavBarSliceVariation>;

/**
 * Primary content in *Promo Bar → Default → Primary*
 */
export interface PromoBarSliceDefaultPrimary {
	/**
	 * Message field in *Promo Bar → Default → Primary*
	 *
	 * - **Field Type**: Text
	 * - **Placeholder**: *None*
	 * - **API ID Path**: promo_bar.default.primary.message
	 * - **Documentation**: https://prismic.io/docs/fields/text
	 */
	message: prismic.KeyTextField;
	
	/**
	 * Link field in *Promo Bar → Default → Primary*
	 *
	 * - **Field Type**: Link
	 * - **Placeholder**: *None*
	 * - **API ID Path**: promo_bar.default.primary.link
	 * - **Documentation**: https://prismic.io/docs/fields/link
	 */
	link: prismic.LinkField<string, string, unknown, prismic.FieldState, never>;
}

/**
 * Default variation for Promo Bar Slice
 *
 * - **API ID**: `default`
 * - **Description**: Default
 * - **Documentation**: https://prismic.io/docs/slices
 */
export type PromoBarSliceDefault = prismic.SharedSliceVariation<"default", Simplify<PromoBarSliceDefaultPrimary>, never>;

/**
 * Slice variation for *Promo Bar*
 */
type PromoBarSliceVariation = PromoBarSliceDefault

/**
 * Promo Bar Shared Slice
 *
 * - **API ID**: `promo_bar`
 * - **Description**: *None*
 * - **Documentation**: https://prismic.io/docs/slices
 */
export type PromoBarSlice = prismic.SharedSlice<"promo_bar", PromoBarSliceVariation>;

/**
 * Item in *Resource Links → Default → Primary → Resources*
 */
export interface ResourceLinksSliceDefaultPrimaryResourcesItem {
	/**
	 * Title field in *Resource Links → Default → Primary → Resources*
	 *
	 * - **Field Type**: Text
	 * - **Placeholder**: *None*
	 * - **API ID Path**: resource_links.default.primary.resources[].title
	 * - **Documentation**: https://prismic.io/docs/fields/text
	 */
	title: prismic.KeyTextField;
	
	/**
	 * Description field in *Resource Links → Default → Primary → Resources*
	 *
	 * - **Field Type**: Text
	 * - **Placeholder**: *None*
	 * - **API ID Path**: resource_links.default.primary.resources[].description
	 * - **Documentation**: https://prismic.io/docs/fields/text
	 */
	description: prismic.KeyTextField;
	
	/**
	 * Link field in *Resource Links → Default → Primary → Resources*
	 *
	 * - **Field Type**: Link
	 * - **Placeholder**: *None*
	 * - **API ID Path**: resource_links.default.primary.resources[].link
	 * - **Documentation**: https://prismic.io/docs/fields/link
	 */
	link: prismic.LinkField<string, string, unknown, prismic.FieldState, never>;
}

/**
 * Primary content in *Resource Links → Default → Primary*
 */
export interface ResourceLinksSliceDefaultPrimary {
	/**
	 * Resources field in *Resource Links → Default → Primary*
	 *
	 * - **Field Type**: Group
	 * - **Placeholder**: *None*
	 * - **API ID Path**: resource_links.default.primary.resources[]
	 * - **Documentation**: https://prismic.io/docs/fields/repeatable-group
	 */
	resources: prismic.GroupField<Simplify<ResourceLinksSliceDefaultPrimaryResourcesItem>>;
	
	/**
	 * Call to Action Heading field in *Resource Links → Default → Primary*
	 *
	 * - **Field Type**: Text
	 * - **Placeholder**: *None*
	 * - **API ID Path**: resource_links.default.primary.cta_heading
	 * - **Documentation**: https://prismic.io/docs/fields/text
	 */
	cta_heading: prismic.KeyTextField;
	
	/**
	 * Call to Action Link field in *Resource Links → Default → Primary*
	 *
	 * - **Field Type**: Link
	 * - **Placeholder**: *None*
	 * - **API ID Path**: resource_links.default.primary.cta_link
	 * - **Documentation**: https://prismic.io/docs/fields/link
	 */
	cta_link: prismic.LinkField<string, string, unknown, prismic.FieldState, never>;
}

/**
 * Default variation for Resource Links Slice
 *
 * - **API ID**: `default`
 * - **Description**: Default
 * - **Documentation**: https://prismic.io/docs/slices
 */
export type ResourceLinksSliceDefault = prismic.SharedSliceVariation<"default", Simplify<ResourceLinksSliceDefaultPrimary>, never>;

/**
 * Slice variation for *Resource Links*
 */
type ResourceLinksSliceVariation = ResourceLinksSliceDefault

/**
 * Resource Links Shared Slice
 *
 * - **API ID**: `resource_links`
 * - **Description**: *None*
 * - **Documentation**: https://prismic.io/docs/slices
 */
export type ResourceLinksSlice = prismic.SharedSlice<"resource_links", ResourceLinksSliceVariation>;

/**
 * Primary content in *Reveal Banner → Default → Primary*
 */
export interface RevealBannerSliceDefaultPrimary {
	/**
	 * Heading field in *Reveal Banner → Default → Primary*
	 *
	 * - **Field Type**: Text
	 * - **Placeholder**: *None*
	 * - **API ID Path**: reveal_banner.default.primary.heading
	 * - **Documentation**: https://prismic.io/docs/fields/text
	 */
	heading: prismic.KeyTextField;
	
	/**
	 * Text field in *Reveal Banner → Default → Primary*
	 *
	 * - **Field Type**: Rich Text
	 * - **Placeholder**: *None*
	 * - **API ID Path**: reveal_banner.default.primary.text
	 * - **Documentation**: https://prismic.io/docs/fields/rich-text
	 */
	text: prismic.RichTextField;
	
	/**
	 * Badge field in *Reveal Banner → Default → Primary*
	 *
	 * - **Field Type**: Text
	 * - **Placeholder**: *None*
	 * - **API ID Path**: reveal_banner.default.primary.badge
	 * - **Documentation**: https://prismic.io/docs/fields/text
	 */
	badge: prismic.KeyTextField;
}

/**
 * Default variation for Reveal Banner Slice
 *
 * - **API ID**: `default`
 * - **Description**: Default
 * - **Documentation**: https://prismic.io/docs/slices
 */
export type RevealBannerSliceDefault = prismic.SharedSliceVariation<"default", Simplify<RevealBannerSliceDefaultPrimary>, never>;

/**
 * Slice variation for *Reveal Banner*
 */
type RevealBannerSliceVariation = RevealBannerSliceDefault

/**
 * Reveal Banner Shared Slice
 *
 * - **API ID**: `reveal_banner`
 * - **Description**: *None*
 * - **Documentation**: https://prismic.io/docs/slices
 */
export type RevealBannerSlice = prismic.SharedSlice<"reveal_banner", RevealBannerSliceVariation>;

/**
 * Primary content in *Split Feature → Default → Primary*
 */
export interface SplitFeatureSliceDefaultPrimary {
	/**
	 * Heading field in *Split Feature → Default → Primary*
	 *
	 * - **Field Type**: Text
	 * - **Placeholder**: *None*
	 * - **API ID Path**: split_feature.default.primary.heading
	 * - **Documentation**: https://prismic.io/docs/fields/text
	 */
	heading: prismic.KeyTextField;
	
	/**
	 * Text field in *Split Feature → Default → Primary*
	 *
	 * - **Field Type**: Rich Text
	 * - **Placeholder**: *None*
	 * - **API ID Path**: split_feature.default.primary.text
	 * - **Documentation**: https://prismic.io/docs/fields/rich-text
	 */
	text: prismic.RichTextField;
	
	/**
	 * Aside title field in *Split Feature → Default → Primary*
	 *
	 * - **Field Type**: Text
	 * - **Placeholder**: *None*
	 * - **API ID Path**: split_feature.default.primary.aside_title
	 * - **Documentation**: https://prismic.io/docs/fields/text
	 */
	aside_title: prismic.KeyTextField;
	
	/**
	 * Aside text field in *Split Feature → Default → Primary*
	 *
	 * - **Field Type**: Rich Text
	 * - **Placeholder**: *None*
	 * - **API ID Path**: split_feature.default.primary.aside_text
	 * - **Documentation**: https://prismic.io/docs/fields/rich-text
	 */
	aside_text: prismic.RichTextField;
}

/**
 * Default variation for Split Feature Slice
 *
 * - **API ID**: `default`
 * - **Description**: Default
 * - **Documentation**: https://prismic.io/docs/slices
 */
export type SplitFeatureSliceDefault = prismic.SharedSliceVariation<"default", Simplify<SplitFeatureSliceDefaultPrimary>, never>;

/**
 * Slice variation for *Split Feature*
 */
type SplitFeatureSliceVariation = SplitFeatureSliceDefault

/**
 * Split Feature Shared Slice
 *
 * - **API ID**: `split_feature`
 * - **Description**: *None*
 * - **Documentation**: https://prismic.io/docs/slices
 */
export type SplitFeatureSlice = prismic.SharedSlice<"split_feature", SplitFeatureSliceVariation>;

declare module "@prismicio/client" {
	interface CreateClient {
		(repositoryNameOrEndpoint: string, options?: prismic.ClientConfig): prismic.Client<AllDocumentTypes>;
	}
	
	interface CreateWriteClient {
		(repositoryNameOrEndpoint: string, options: prismic.WriteClientConfig): prismic.WriteClient<AllDocumentTypes>;
	}
	
	interface CreateMigration {
		(): prismic.Migration<AllDocumentTypes>;
	}
	
	namespace Content {
		export type {
			CtaBlockDocument,
			CtaBlockDocumentData,
			HomepageDocument,
			HomepageDocumentData,
			HomepageDocumentDataSlicesSlice,
			PageDocument,
			PageDocumentData,
			PageDocumentDataSlicesSlice,
			AllDocumentTypes,
			CallToActionSlice,
			CallToActionSliceDefaultPrimary,
			CallToActionSliceSharedPrimary,
			CallToActionSliceVariation,
			CallToActionSliceDefault,
			CallToActionSliceShared,
			CardGridSlice,
			CardGridSliceDefaultPrimaryCardsItem,
			CardGridSliceDefaultPrimary,
			CardGridSliceVariation,
			CardGridSliceDefault,
			HeroSlice,
			HeroSliceDefaultPrimary,
			HeroSliceVariation,
			HeroSliceDefault,
			MixedCardsSlice,
			MixedCardsSliceDefaultPrimaryItemsItem,
			MixedCardsSliceDefaultPrimary,
			MixedCardsSliceVariation,
			MixedCardsSliceDefault,
			NavBarSlice,
			NavBarSliceDefaultPrimaryLinksItem,
			NavBarSliceDefaultPrimary,
			NavBarSliceStickyPrimaryLinksItem,
			NavBarSliceStickyPrimary,
			NavBarSliceVariation,
			NavBarSliceDefault,
			NavBarSliceSticky,
			PromoBarSlice,
			PromoBarSliceDefaultPrimary,
			PromoBarSliceVariation,
			PromoBarSliceDefault,
			ResourceLinksSlice,
			ResourceLinksSliceDefaultPrimaryResourcesItem,
			ResourceLinksSliceDefaultPrimary,
			ResourceLinksSliceVariation,
			ResourceLinksSliceDefault,
			RevealBannerSlice,
			RevealBannerSliceDefaultPrimary,
			RevealBannerSliceVariation,
			RevealBannerSliceDefault,
			SplitFeatureSlice,
			SplitFeatureSliceDefaultPrimary,
			SplitFeatureSliceVariation,
			SplitFeatureSliceDefault
		}
	}
}