/*
 * Do not remove or alter the notices in this preamble.
 *
 * This software is owned by Worldline and may not be be altered, copied, reproduced, republished, uploaded, posted, transmitted or distributed in any way, without the prior written consent of Worldline.
 *
 * Copyright © 2026 Worldline and/or its affiliates.
 *
 * All rights reserved. License grant and user rights and obligations according to the applicable license agreement.
 *
 * Please contact Worldline for questions regarding license and user rights.
 */
<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, shallowRef } from 'vue';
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
import { useRouter } from 'vue-router';
import RouterService from '../../services/RouterService.ts';
import LoaderService from '../../services/LoaderService.ts';
import StorageService from '@shared/services/StorageService';
import NumberFormatter from '@shared/utilities/NumberFormatter';
import EncryptionService from '@shared/services/EncryptionService';
import GooglePayUtility, { GOOGLE_PAY_CONTAINER_ID } from '@shared/utilities/GooglePayUtility';
import translations from '../../translations/translations.ts';
import Logo from '../../components/Logo/Logo.vue';
import PaymentProductService from '@shared/services/PaymentProductService.ts';

const router = useRouter();
const { redirectToPage } = RouterService(router);

const sdk = shallowRef<OnlinePaymentSdk>();
const paymentProduct = shallowRef<PaymentProduct | null>(null);
const paymentContext = ref<PaymentContextWithAmount | null>(StorageService.getPaymentContext());
const paymentResult = shallowRef<GooglePayPaymentResult | null>(null);

const errorMessage = ref('');
const isMounted = ref(false);

let googlePay: GooglePayInstance | null = null;
// With authorizePayment the token arrives there, not in paymentSuccess.
let encryptedPaymentData: string | undefined;
let isActive = true;

const initData = async () => {
    LoaderService.show();

    try {
        sdk.value = init(StorageService.getSessionData()!);
        paymentProduct.value = await PaymentProductService.getPaymentProduct(
            sdk.value,
            Number(StorageService.getPaymentProductId()),
            paymentContext.value!
        );

        if (!paymentProduct.value) {
            redirectToPage('/payment');
            return;
        }

        const instance = await sdk.value
            .googlePay(paymentContext.value!)
            .config(
                GooglePayUtility.createConfig(paymentContext.value!.amountOfMoney.amount, (result) => {
                    encryptedPaymentData = result.encryptedPaymentData;
                })
            )
            .on('paymentSuccess', (result) => {
                errorMessage.value = '';
                paymentResult.value = result;
            })
            .on('paymentError', (error) => (errorMessage.value = error.message))
            .mount(GOOGLE_PAY_CONTAINER_ID);

        if (!isActive) {
            instance.unmount();
            return;
        }

        googlePay = instance;
        isMounted.value = true;
    } finally {
        LoaderService.hide();
    }
};

onMounted(() => {
    initData().catch(
        (error: SdkError) =>
            (errorMessage.value = GooglePayUtility.isNotAvailable(error)
                ? translations.google_pay_not_available
                : error.message)
    );
});

onBeforeUnmount(() => {
    isActive = false;
    googlePay?.unmount();
});

const continuePayment = async () => {
    const token = paymentResult.value?.encryptedPaymentData ?? encryptedPaymentData;

    if (!sdk.value || !paymentProduct.value || !paymentResult.value || !token) {
        return;
    }

    const paymentRequest = new PaymentRequest(paymentProduct.value);

    paymentRequest.setValue('encryptedPaymentData', token);

    if (!paymentRequest.validate().isValid) {
        errorMessage.value = translations.google_pay_data_not_valid;
        return;
    }

    try {
        await EncryptionService.encrypt(sdk.value, paymentRequest);
        StorageService.setPaymentRequest(paymentRequest, paymentResult.value.total);
        redirectToPage('/payment/finalize');
    } catch (error) {
        errorMessage.value = (error as SdkError).message;
    }
};

const formatAmount = (amount: number) =>
    NumberFormatter.formatAmount(paymentContext.value?.amountOfMoney.currencyCode ?? 'EUR', amount);
</script>

<template>
    <div class="page flex column center">
        <Logo />
        <h1 class="m-0">{{ translations.pay_with_google_pay }}</h1>
        <p class="self-start m-0">
            <strong>
                {{ translations.total_amount }}
                {{ paymentContext && formatAmount(paymentContext.amountOfMoney.amount) }}
                {{ paymentContext?.amountOfMoney.currencyCode }}
            </strong>
        </p>
        <RouterLink to="/payment/" class="button link self-start">
            {{ translations.back_to_payment_method_selection }}
        </RouterLink>
        <div class="form google-pay-panel form-max-height" :class="{ invisible: !isMounted }" :hidden="!!paymentResult">
            <p class="m-0">{{ translations.google_pay_description }}</p>
            <p class="m-0">{{ translations.google_pay_shipping_info }}</p>
            <div :id="GOOGLE_PAY_CONTAINER_ID" class="google-pay-button"></div>
        </div>
        <div v-if="paymentResult" class="form google-pay-panel">
            <h2 class="m-0">{{ translations.customer_details }}</h2>
            <dl class="google-pay-summary">
                <dt>{{ translations.card }}</dt>
                <dd>{{ paymentResult.cardDescription ?? '-' }}</dd>
                <dt>{{ translations.total }}</dt>
                <dd>{{ formatAmount(paymentResult.total.amount) }} {{ paymentContext?.amountOfMoney.currencyCode }}</dd>
                <dt>{{ translations.shipping_option }}</dt>
                <dd>{{ paymentResult.shippingOptionId ?? '-' }}</dd>
                <dt>{{ translations.email }}</dt>
                <dd>{{ paymentResult.email ?? '-' }}</dd>
                <dt>{{ translations.shipping_address }}</dt>
                <dd>
                    <template v-if="paymentResult.shippingAddress">
                        <div
                            v-for="(line, index) in GooglePayUtility.formatAddress(paymentResult.shippingAddress)"
                            :key="index"
                        >
                            {{ line }}
                        </div>
                    </template>
                    <template v-else>-</template>
                </dd>
                <dt>{{ translations.billing_address }}</dt>
                <dd>
                    <template v-if="paymentResult.billingAddress">
                        <div
                            v-for="(line, index) in GooglePayUtility.formatAddress(paymentResult.billingAddress)"
                            :key="index"
                        >
                            {{ line }}
                        </div>
                    </template>
                    <template v-else>-</template>
                </dd>
            </dl>
            <button type="button" class="button primary" @click="continuePayment">{{ translations.continue }}</button>
        </div>
        <div v-if="errorMessage" id="errorMessage" class="error">{{ errorMessage }}</div>
    </div>
</template>
