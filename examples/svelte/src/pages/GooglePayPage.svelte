<!--
 * Do not remove or alter the notices in this preamble.
 *
 * This software is owned by Worldline and may not be be altered, copied, reproduced, republished, uploaded, posted, transmitted or distributed in any way, without the prior written consent of Worldline.
 *
 * Copyright © 2026 Worldline and/or its affiliates.
 *
 * All rights reserved. License grant and user rights and obligations according to the applicable license agreement.
 *
 * Please contact Worldline for questions regarding license and user rights.
-->
<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import StorageService from '#shared/services/StorageService';
	import NumberFormatter from '#shared/utilities/NumberFormatter';
	import EncryptionService from '#shared/services/EncryptionService';
	import PaymentProductService from '#shared/services/PaymentProductService';
	import GooglePayUtility, { GOOGLE_PAY_CONTAINER_ID } from '#shared/utilities/GooglePayUtility';
	import {
		type GooglePayInstance,
		type GooglePayPaymentResult,
		init,
		type OnlinePaymentSdk,
		type PaymentContextWithAmount,
		type PaymentProduct,
		PaymentRequest,
		type SdkError
	} from 'onlinepayments-sdk-client-js';
	import { translations } from '../translations/translations';
	import Logo from '../components/Logo/Logo.svelte';
	import { loader } from '../stores/loader';
	import Loader from '../components/Loader/Loader.svelte';

	let sdk: OnlinePaymentSdk | null = null;
	let paymentProduct: PaymentProduct | null = null;
	let paymentContext: PaymentContextWithAmount | null = null;
	let paymentResult: GooglePayPaymentResult | null = null;
	let errorMessage = '';
	let isMounted = false;
	let isActive = true;
	let googlePay: GooglePayInstance | null = null;
	// With authorizePayment the token arrives there, not in paymentSuccess.
	let encryptedPaymentData: string | undefined;

	const initData = async () => {
		const sessionData = StorageService.getSessionData();
		const productId = StorageService.getPaymentProductId();
		const context = StorageService.getPaymentContext();

		if (!sessionData || !context) {
			goto(resolve('/'));

			return;
		}

		if (!productId) {
			goto(resolve('/payment'));

			return;
		}

		loader.show();

		try {
			paymentContext = context;
			sdk = init(sessionData);
			paymentProduct = await PaymentProductService.getPaymentProduct(
				sdk,
				Number(productId),
				context
			);

			if (!paymentProduct) {
				goto(resolve('/payment'));

				return;
			}

			const instance = await sdk
				.googlePay(context)
				.config(
					GooglePayUtility.createConfig(context.amountOfMoney.amount, (result) => {
						encryptedPaymentData = result.encryptedPaymentData;
					})
				)
				.on('paymentSuccess', (result) => {
					errorMessage = '';
					paymentResult = result;
				})
				.on('paymentError', (error) => (errorMessage = error.message))
				.mount(GOOGLE_PAY_CONTAINER_ID);

			if (!isActive) {
				instance.unmount();

				return;
			}

			googlePay = instance;
			isMounted = true;
		} finally {
			loader.hide();
		}
	};

	const continuePayment = async () => {
		const token = paymentResult?.encryptedPaymentData ?? encryptedPaymentData;

		if (!sdk || !paymentProduct || !paymentResult || !token) {
			return;
		}

		const paymentRequest = new PaymentRequest(paymentProduct);

		paymentRequest.setValue('encryptedPaymentData', token);

		if (!paymentRequest.validate().isValid) {
			errorMessage = translations.google_pay_data_not_valid;

			return;
		}

		try {
			await EncryptionService.encrypt(sdk, paymentRequest);
			StorageService.setPaymentRequest(paymentRequest, paymentResult.total);
			goto(resolve('/payment/finalize'));
		} catch (error) {
			errorMessage = (error as SdkError).message;
		}
	};

	const formatAmount = (amount: number) =>
		NumberFormatter.formatAmount(paymentContext?.amountOfMoney.currencyCode ?? 'EUR', amount);

	onMount(() => {
		initData().catch(
			(error: SdkError) =>
				(errorMessage = GooglePayUtility.isNotAvailable(error)
					? translations.google_pay_not_available
					: error.message)
		);
	});

	onDestroy(() => {
		isActive = false;
		googlePay?.unmount();
	});
</script>

<Loader />

<div class="page flex column center">
	<Logo />
	<h1 class="m-0">{translations.pay_with_google_pay}</h1>
	<p class="self-start m-0">
		<strong>
			{translations.total_amount}
			{#if paymentContext}
				{formatAmount(paymentContext.amountOfMoney.amount)}
				{paymentContext.amountOfMoney.currencyCode}
			{/if}
		</strong>
	</p>

	<a class="button link self-start" href={resolve('/payment')}>
		{translations.back_to_payment_method_selection}
	</a>

	<div
		class="form google-pay-panel form-max-height"
		class:invisible={!isMounted}
		hidden={!!paymentResult}
	>
		<p class="m-0">{translations.google_pay_description}</p>
		<p class="m-0">{translations.google_pay_shipping_info}</p>
		<div id={GOOGLE_PAY_CONTAINER_ID} class="google-pay-button"></div>
	</div>

	{#if paymentResult}
		<div class="form google-pay-panel">
			<h2 class="m-0">{translations.customer_details}</h2>
			<dl class="google-pay-summary">
				<dt>{translations.card}</dt>
				<dd>{paymentResult.cardDescription ?? '-'}</dd>
				<dt>{translations.total}</dt>
				<dd>
					{formatAmount(paymentResult.total.amount)}
					{paymentContext?.amountOfMoney.currencyCode}
				</dd>
				<dt>{translations.shipping_option}</dt>
				<dd>{paymentResult.shippingOptionId ?? '-'}</dd>
				<dt>{translations.email}</dt>
				<dd>{paymentResult.email ?? '-'}</dd>
				<dt>{translations.shipping_address}</dt>
				<dd>
					{#if paymentResult.shippingAddress}
						{#each GooglePayUtility.formatAddress(paymentResult.shippingAddress) as line, index (index)}
							<div>{line}</div>
						{/each}
					{:else}
						-
					{/if}
				</dd>
				<dt>{translations.billing_address}</dt>
				<dd>
					{#if paymentResult.billingAddress}
						{#each GooglePayUtility.formatAddress(paymentResult.billingAddress) as line, index (index)}
							<div>{line}</div>
						{/each}
					{:else}
						-
					{/if}
				</dd>
			</dl>
			<button type="button" class="button primary" on:click={continuePayment}>
				{translations.continue}
			</button>
		</div>
	{/if}

	{#if errorMessage}
		<div id="errorMessage" class="error">{errorMessage}</div>
	{/if}
</div>
