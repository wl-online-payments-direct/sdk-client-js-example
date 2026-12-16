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
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import {
		type AccountOnFile,
		init,
		type OnlinePaymentSdk,
		type PaymentContextWithAmount
	} from 'onlinepayments-sdk-client-js';
	import { PaymentProduct } from 'onlinepayments-sdk-client-js';
	import Input from '../components/FormFields/Input/Input.svelte';
	import Logo from '../components/Logo/Logo.svelte';
	import StorageService from '#shared/services/StorageService';
	import NumberFormatter from '#shared/utilities/NumberFormatter';
	import PaymentRequestUtility from '#shared/utilities/PaymentRequestUtility';
	import { translations } from '../translations/translations';
	import { loader } from '../stores/loader';
	import { resolve } from '$app/paths';
	import PaymentProductService from '#shared/services/PaymentProductService';
	import Loader from '../components/Loader/Loader.svelte';

	type AccountOnFileField = 'expiryDate' | 'cardholderName';

	const ACCOUNT_ON_FILE_FIELDS: AccountOnFileField[] = ['expiryDate', 'cardholderName'];

	let sdk: OnlinePaymentSdk | null = null;
	let paymentContext: PaymentContextWithAmount | null;
	let paymentProduct: PaymentProduct | null;
	let accountOnFile: AccountOnFile | undefined;
	let cvv: string = '';
	let error: boolean = false;
	let isLoading: boolean = true;
	let writableFields: AccountOnFileField[] = [];
	let values: Record<AccountOnFileField, string> = { expiryDate: '', cardholderName: '' };
	let fieldErrors: Record<AccountOnFileField, boolean> = {
		expiryDate: false,
		cardholderName: false
	};
	let errorMessage: string = '';

	const initData = async () => {
		loader.show();
		const sessionData = StorageService.getSessionData();
		paymentContext = (StorageService.getPaymentContext() as PaymentContextWithAmount) ?? null;

		if (!sessionData) {
			goto(resolve('/'));

			return;
		}

		sdk = init(sessionData);

		const productId = StorageService.getPaymentProductId();
		const accountOnFileId = StorageService.getAccountOnFileId();

		if (!productId || !accountOnFileId || !paymentContext) {
			goto(resolve('/payment'));

			return;
		}

		if (productId) {
			paymentProduct = await PaymentProductService.getPaymentProduct(
				sdk,
				productId,
				paymentContext
			);

			if (paymentProduct) {
				isLoading = false;
				accountOnFile = paymentProduct?.accountsOnFile.find(
					(aof) => aof.id === accountOnFileId
				);

				writableFields = ACCOUNT_ON_FILE_FIELDS.filter(
					(field) => hasField(field) && !!accountOnFile?.isWritable(field)
				);
				values = {
					expiryDate: getMaskedValue('expiryDate', accountOnFile?.getValue('expiryDate')),
					cardholderName: accountOnFile?.getValue('cardholderName') ?? ''
				};

				loader.hide();
				return;
			}
		}

		loader.hide();
	};

	onMount((): void => {
		initData().catch((error) => console.error(error));
	});

	/**
	 * Handles CVV input changes, validates, masks, and updates the state.
	 *
	 * @param value - The raw CVV value entered by the user
	 */
	const handleChangeCvv = (value: string): void => {
		const request = PaymentRequestUtility.get(paymentProduct, 'cvv', value);
		if (!request) {
			return;
		}

		const field = request.getField('cvv')!;
		field.setValue(value);
		const masked: string | undefined = field.getMaskedValue();

		error = !field.validate().isValid;
		cvv = masked ?? value;
	};

	const onCvvChange = (e: Event) => {
		const value = (e.target as HTMLInputElement).value;
		handleChangeCvv(value);
	};

	/**
	 * Checks whether the selected payment product has the given field.
	 *
	 * @param id - The field id
	 * @returns True if the payment product has the field
	 */
	const hasField = (id: string): boolean => {
		return !!paymentProduct?.fields.find((field) => field.id === id);
	};

	/**
	 * Applies the payment product mask of the given field to a value.
	 *
	 * @param key - The field id
	 * @param value - The raw value
	 * @returns The masked value if available, otherwise the raw value or empty string
	 */
	const getMaskedValue = (key: string, value?: string): string => {
		const request = PaymentRequestUtility.get(paymentProduct, key, value);

		return request?.getField(key).getMaskedValue() ?? value ?? '';
	};

	/**
	 * Handles changes of a writable account on file field, validates, masks, and updates the state.
	 *
	 * @param key - The field id
	 * @param e - The input event
	 */
	const onFieldChange = (key: AccountOnFileField, e: Event): void => {
		const value = (e.target as HTMLInputElement).value;
		const field = PaymentRequestUtility.get(paymentProduct, key, value)?.getField(key);

		values = { ...values, [key]: field?.getMaskedValue() ?? value };
		fieldErrors = { ...fieldErrors, [key]: !field?.validate().isValid };
	};

	/**
	 * Handles the credit card form submission.
	 *
	 * @param event - The form submit event
	 */
	const handleSubmit = (event: Event): void => {
		event.preventDefault();

		const request = PaymentRequestUtility.get(paymentProduct);
		if (!request || !accountOnFile || !paymentProduct) {
			return;
		}

		request.setAccountOnFile(accountOnFile);

		if (hasField('cvv')) {
			request.setValue('cvv', cvv);
		}

		writableFields
			.filter(
				(field) => values[field] !== getMaskedValue(field, accountOnFile?.getValue(field))
			)
			.forEach((field) => request.setValue(field, values[field]));

		const validationResult = request.validate();
		if (!validationResult.isValid) {
			errorMessage =
				'Errors: ' +
				validationResult.errors
					.map((error) => `${error.paymentProductFieldId}: ${error.errorMessage}`)
					.join(', ');
			return;
		}

		errorMessage = '';

		StorageService.setPaymentRequest(request);

		StorageService.setCardPaymentSpecificData({
			token: accountOnFile.id,
			cvv,
			paymentProductId: paymentProduct.id
		});

		goto(resolve('/payment/finalize'));
	};

	/**
	 * Navigates the user back to the payment selection page.
	 */
	const navigateToPayment = (): void => {
		void goto(resolve('/payment'));
	};
</script>

<Loader />

<div class="page flex column center">
	<Logo />
	<h1 class="m-0">{translations.pay_with_a_credit_card}</h1>

	<p class="self-start m-0">
		<strong>
			{translations.total_amount}
			{#if paymentContext?.amountOfMoney}
				{NumberFormatter.formatAmount(
					paymentContext.amountOfMoney.currencyCode,
					paymentContext.amountOfMoney.amount
				)}
				{paymentContext.amountOfMoney.currencyCode}
			{/if}
		</strong>
	</p>

	<p class="self-start m-0">
		{translations.selected_card_type}
		{paymentProduct?.label}
	</p>

	<button class="button link self-start" on:click={navigateToPayment}>
		{translations.back_to_payment_method_selection}
	</button>

	<form
		class="form form-max-height {isLoading ? 'invisible' : ''}"
		on:submit|preventDefault={handleSubmit}
	>
		<Input
			id="cardNumber"
			type="text"
			label={translations.card_number}
			value={accountOnFile?.label}
			disabled
			required
		/>

		<div class="flex row">
			<Input
				id="expiryDate"
				type="text"
				label={translations.expiry_date}
				value={values.expiryDate}
				disabled={!writableFields.includes('expiryDate')}
				required
				on:input={(e) => onFieldChange('expiryDate', e)}
				fieldAttrs={{ class: fieldErrors.expiryDate ? 'error' : '' }}
			/>

			{#if hasField('cvv')}
				<Input
					id="cvv"
					type="text"
					label={translations.security_code}
					bind:value={cvv}
					required
					on:input={(e) => onCvvChange(e)}
					fieldAttrs={{ step: '1', class: error ? 'error' : '' }}
				/>
			{/if}
		</div>

		<Input
			id="cardholderName"
			type="text"
			label={translations.cardholder_name}
			value={values.cardholderName}
			disabled={!writableFields.includes('cardholderName')}
			required
			on:input={(e) => onFieldChange('cardholderName', e)}
			fieldAttrs={{ class: fieldErrors.cardholderName ? 'error' : '' }}
		/>

		<button class="button primary" type="submit">
			{translations.pay_now}
		</button>
	</form>

	<div id="error" class="error">{errorMessage}</div>
</div>
