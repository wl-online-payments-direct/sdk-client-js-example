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
import { computed, onMounted, reactive, ref, shallowRef } from 'vue';
import {
    type AccountOnFile,
    init,
    type OnlinePaymentSdk,
    type PaymentContextWithAmount,
    PaymentProduct
} from 'onlinepayments-sdk-client-js';
import { RouterLink, useRouter } from 'vue-router';
import RouterService from '../../services/RouterService.ts';
import StorageService from '@shared/services/StorageService';
import NumberFormatter from '@shared/utilities/NumberFormatter';
import PaymentRequestUtility from '@shared/utilities/PaymentRequestUtility';
import LoaderService from '../../services/LoaderService.ts';
import Input from '../../components/FormFields/Input/Input.vue';
import Logo from '../../components/Logo/Logo.vue';
import translations from '../../translations/translations.ts';
import PaymentProductService from '@shared/services/PaymentProductService.ts';

type AccountOnFileField = 'expiryDate' | 'cardholderName';

const ACCOUNT_ON_FILE_FIELDS: AccountOnFileField[] = ['expiryDate', 'cardholderName'];

const router = useRouter();
const { redirectToPage } = RouterService(router);

const cvv = ref('');
const writableFields = ref<AccountOnFileField[]>([]);
const values = reactive<Record<AccountOnFileField, string>>({ expiryDate: '', cardholderName: '' });
const errorMessage = ref('');

const sdk = shallowRef<OnlinePaymentSdk>();
const paymentContext = shallowRef<PaymentContextWithAmount>();
const paymentProduct = shallowRef<PaymentProduct | null>(null);
const accountOnFile = ref<AccountOnFile>();

const dirtyFields = reactive({
    cvv: false,
    expiryDate: false,
    cardholderName: false
});

const errors = computed(() => ({
    cvv: dirtyFields.cvv ? handleValidateField('cvv', cvv.value) : false,
    expiryDate: dirtyFields.expiryDate ? handleValidateField('expiryDate', values.expiryDate) : false,
    cardholderName: dirtyFields.cardholderName ? handleValidateField('cardholderName', values.cardholderName) : false
}));

const sessionDetails = StorageService.getSessionData();
const context = StorageService.getPaymentContext();
const productId = StorageService.getPaymentProductId();
const accountOnFileId = StorageService.getAccountOnFileId();

const isLoading = ref(true);

const initData = async () => {
    LoaderService.show();
    if (sessionDetails) {
        sdk.value = init(sessionDetails);
    }

    if (context) {
        paymentContext.value = context;
    }

    if (productId) {
        paymentProduct.value = await PaymentProductService.getPaymentProduct(
            sdk.value!,
            productId,
            paymentContext.value!
        );
    }

    if (!paymentProduct.value) {
        redirectToPage('/payment');
    }

    if (accountOnFileId) {
        if (paymentProduct.value) {
            accountOnFile.value = paymentProduct.value.accountsOnFile.find((aof) => aof.id === accountOnFileId);

            writableFields.value = ACCOUNT_ON_FILE_FIELDS.filter(
                (field) => hasField(field) && !!accountOnFile.value?.isWritable(field)
            );
            values.expiryDate = getMaskedValue('expiryDate', accountOnFile.value?.getValue('expiryDate'));
            values.cardholderName = accountOnFile.value?.getValue('cardholderName') ?? '';
        }
    }

    isLoading.value = false;
    LoaderService.hide();
};

onMounted(() => {
    initData().catch((error) => console.log(error));
});

const handleValidateField = (key: string, value: string) => {
    const paymentRequest = PaymentRequestUtility.get(paymentProduct.value, key, value);

    return !paymentRequest?.getField(key).validate().isValid;
};

const getCvvMaskedValue = () => {
    const request = PaymentRequestUtility.get(paymentProduct.value, 'cvv', cvv.value);
    cvv.value = request?.getField('cvv').getMaskedValue() ?? cvv.value ?? '';
    dirtyFields['cvv'] = true;
};

const hasField = (id: string) => !!paymentProduct.value?.fields.find((field) => field.id === id);

const getMaskedValue = (key: string, value?: string) => {
    const paymentRequest = PaymentRequestUtility.get(paymentProduct.value, key, value);

    return paymentRequest?.getField(key).getMaskedValue() ?? value ?? '';
};

const handleChangeField = (key: AccountOnFileField, value: string) => {
    values[key] = getMaskedValue(key, value);
    dirtyFields[key] = true;
};

const handleSubmit = () => {
    const paymentRequest = PaymentRequestUtility.get(paymentProduct.value);
    if (!paymentRequest || !accountOnFile.value || !paymentProduct.value) {
        return;
    }

    paymentRequest.setAccountOnFile(accountOnFile.value);

    if (hasField('cvv')) {
        paymentRequest.setValue('cvv', cvv.value);
    }

    writableFields.value
        .filter((field) => values[field] !== getMaskedValue(field, accountOnFile.value?.getValue(field)))
        .forEach((field) => paymentRequest.setValue(field, values[field]));

    const validationResult = paymentRequest.validate();
    if (!validationResult.isValid) {
        errorMessage.value =
            'Errors: ' +
            validationResult.errors.map((error) => `${error.paymentProductFieldId}: ${error.errorMessage}`).join(', ');
        return;
    }

    errorMessage.value = '';

    StorageService.setPaymentRequest(paymentRequest);

    StorageService.setCardPaymentSpecificData({
        token: accountOnFile.value.id,
        cvv: cvv.value,
        paymentProductId: paymentProduct.value.id
    });

    redirectToPage('/payment/finalize');
};
</script>

<template>
    <div class="page flex column center">
        <Logo />
        <h1 class="m-0">{{ translations.pay_with_a_credit_card }}</h1>
        <p class="self-start m-0">
            <strong
                >Total amount:
                {{
                    paymentContext?.amountOfMoney?.currencyCode &&
                    paymentContext?.amountOfMoney.amount &&
                    NumberFormatter.formatAmount(
                        paymentContext?.amountOfMoney.currencyCode,
                        paymentContext?.amountOfMoney.amount
                    )
                }}
                {{ paymentContext?.amountOfMoney.currencyCode }}</strong
            >
        </p>
        <p class="self-start m-0">{{ translations.selected_card_type }} {{ paymentProduct?.label }}</p>
        <RouterLink to="/payment" class="button link self-start">
            {{ translations.back_to_payment_method_selection }}
        </RouterLink>
        <form :class="{ form: true, 'form-max-height': true, invisible: isLoading }" @submit.prevent="handleSubmit">
            <Input
                id="card-number"
                :label="translations.card_number"
                required
                disabled
                :model-value="accountOnFile?.label"
            />
            <div class="flex row">
                <Input
                    id="expiry-date"
                    :label="translations.expiry_date"
                    required
                    :disabled="!writableFields.includes('expiryDate')"
                    :model-value="values.expiryDate"
                    @update:model-value="(value) => handleChangeField('expiryDate', value)"
                    :fieldAttrs="{ className: errors.expiryDate ? 'error' : '' }"
                />
                <Input
                    v-if="hasField('cvv')"
                    id="cvv"
                    :label="translations.security_code"
                    required
                    type="number"
                    v-model="cvv"
                    @update:model-value="() => getCvvMaskedValue()"
                    :fieldAttrs="{ className: errors.cvv ? 'error' : '' }"
                />
            </div>
            <Input
                id="cardholder-name"
                :label="translations.cardholder_name"
                required
                :disabled="!writableFields.includes('cardholderName')"
                :model-value="values.cardholderName"
                @update:model-value="(value) => handleChangeField('cardholderName', value)"
                :fieldAttrs="{ className: errors.cardholderName ? 'error' : '' }"
            />
            <button class="button primary" type="submit">{{ translations.pay_now }}</button>
        </form>
        <div id="error" class="error">
            {{ errorMessage }}
        </div>
    </div>
</template>
